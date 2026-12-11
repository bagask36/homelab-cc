import { PassThrough, type Readable } from "node:stream";

import { getDockerClient } from "@/lib/docker/client";

export type ExecResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
};

const MAX_CAPTURE = 64 * 1024;

function capture(stream: PassThrough) {
  const chunks: Buffer[] = [];
  let size = 0;
  stream.on("data", (chunk: Buffer) => {
    // Keep the tail: errors are usually at the end.
    chunks.push(chunk);
    size += chunk.length;
    while (size > MAX_CAPTURE && chunks.length > 1) {
      size -= chunks.shift()!.length;
    }
  });
  return () => Buffer.concat(chunks).toString("utf8");
}

/**
 * Runs a command inside a container, optionally streaming `input` to its
 * stdin, and waits for it to exit.
 */
export async function execInContainer(
  containerId: string,
  cmd: string[],
  options: { env?: string[]; input?: Readable } = {}
): Promise<ExecResult> {
  const docker = getDockerClient();
  const exec = await docker.getContainer(containerId).exec({
    Cmd: cmd,
    Env: options.env ?? [],
    AttachStdin: Boolean(options.input),
    AttachStdout: true,
    AttachStderr: true,
    Tty: false,
  });

  const stream = (await exec.start({
    hijack: true,
    stdin: Boolean(options.input),
  })) as NodeJS.ReadWriteStream;

  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const readStdout = capture(stdout);
  const readStderr = capture(stderr);
  docker.modem.demuxStream(stream, stdout, stderr);

  const finished = new Promise<void>((resolve, reject) => {
    stream.on("end", () => resolve());
    stream.on("close", () => resolve());
    stream.on("error", reject);
  });

  if (options.input) {
    options.input.on("error", (error) => stream.emit("error", error));
    options.input.pipe(stream);
  }

  await finished;

  // The exec can report Running for a moment after the stream closes.
  let inspect = await exec.inspect();
  for (let i = 0; i < 50 && inspect.Running; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    inspect = await exec.inspect();
  }

  return {
    exitCode: inspect.ExitCode ?? null,
    stdout: readStdout(),
    stderr: readStderr(),
  };
}
