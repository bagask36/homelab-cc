"use client";

import { useEffect, useState } from "react";
import {
  BotIcon,
  BrainCircuitIcon,
  ClockIcon,
  LayersIcon,
  LoaderCircleIcon,
  PlayIcon,
  SendIcon,
  SquareIcon,
} from "lucide-react";

import { DashboardPanel } from "@/components/dashboard/panel";
import { OllamaApiKeysPanel } from "@/components/ollama/ollama-api-keys";
import { SummaryCard } from "@/components/dashboard/summary-card";
import { StatusIndicator } from "@/components/shared/status-indicator";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useOllama } from "@/hooks/useOllama";
import { formatBytesCompact, formatTimestamp } from "@/lib/monitoring/format";
import { cn } from "@/lib/utils";
import type { OllamaActionResponse } from "@/types/ollama-control";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  model: string;
};

let messageCounter = 0;
// crypto.randomUUID() is unavailable over plain HTTP on a LAN address.
function nextMessageId(): string {
  messageCounter += 1;
  return `msg-${Date.now()}-${messageCounter}`;
}

export function OllamaOverview() {
  const { data, error, isLoading, mutate } = useOllama();
  const online = data?.online ?? false;
  const running = new Set(data?.runningModels ?? []);

  const [selectedModel, setSelectedModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyModel, setBusyModel] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    if (!selectedModel && data?.models?.length) {
      queueMicrotask(() => {
        setSelectedModel(data.models![0]!.name);
      });
    }
  }, [data?.models, selectedModel]);

  async function postAction(
    path: "/api/ollama/run" | "/api/ollama/stop",
    body: Record<string, unknown>
  ): Promise<OllamaActionResponse> {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const payload = (await response.json().catch(() => null)) as
      | OllamaActionResponse
      | null;

    if (!response.ok) {
      throw new Error(
        payload?.errors?.[0] ?? `Request failed (${response.status})`
      );
    }

    return (
      payload ?? {
        status: "ok",
      }
    );
  }

  async function handleLoad(model: string) {
    setActionError(null);
    setBusyModel(model);
    try {
      await postAction("/api/ollama/run", { model });
      setSelectedModel(model);
      await mutate();
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Failed to load model"
      );
    } finally {
      setBusyModel(null);
    }
  }

  async function handleUnload(model: string) {
    setActionError(null);
    setBusyModel(model);
    try {
      await postAction("/api/ollama/stop", { model });
      await mutate();
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Failed to unload model"
      );
    } finally {
      setBusyModel(null);
    }
  }

  async function handleGenerate() {
    if (!selectedModel || !prompt.trim()) return;

    const text = prompt.trim();
    const model = selectedModel;
    setActionError(null);
    setIsGenerating(true);
    setPrompt("");
    setMessages((current) => [
      ...current,
      { id: nextMessageId(), role: "user", content: text, model },
    ]);

    try {
      const result = await postAction("/api/ollama/run", {
        model,
        prompt: text,
      });
      setMessages((current) => [
        ...current,
        {
          id: nextMessageId(),
          role: "assistant",
          content: result.response?.trim() || "(empty response)",
          model,
        },
      ]);
      await mutate();
    } catch (caught) {
      setActionError(
        caught instanceof Error ? caught.message : "Failed to run prompt"
      );
      setPrompt((current) => current || text);
    } finally {
      setIsGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Ollama</h2>
        <p className="text-sm text-muted-foreground">
          Local LLM runtime — load models, run prompts, and unload from memory
        </p>
      </div>

      {error && !data && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Unable to reach Ollama. {error.message}
        </div>
      )}

      {actionError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {actionError}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <SummaryCard
          title="Status"
          tone={online ? "teal" : "rose"}
          value={isLoading && !data ? "…" : online ? "Online" : "Offline"}
          subtitle={data?.errors?.[0] ?? "API probe"}
          icon={BrainCircuitIcon}
        />
        <SummaryCard
          title="Response Time"
          tone="sky"
          value={
            data?.responseTimeMs != null ? `${data.responseTimeMs} ms` : "—"
          }
          subtitle="GET /api/tags"
          icon={ClockIcon}
        />
        <SummaryCard
          title="Models"
          tone="indigo"
          value={
            isLoading && !data ? "…" : String(data?.models?.length ?? "—")
          }
          subtitle={`Updated ${formatTimestamp(data?.timestamp)}`}
          icon={LayersIcon}
        />
      </section>

      <DashboardPanel
        title="Available Models"
        description="Load into memory or unload when finished"
      >
        {data?.models && data.models.length > 0 ? (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {data.models.map((model) => {
              const isRunning = running.has(model.name);
              const isBusy = busyModel === model.name;

              return (
                <li
                  key={model.name}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium">{model.name}</p>
                      {isRunning && (
                        <Badge variant="secondary">Running</Badge>
                      )}
                    </div>
                    {model.modifiedAt && (
                      <p className="text-xs text-muted-foreground">
                        Modified {new Date(model.modifiedAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {model.size ? formatBytesCompact(model.size) : "—"}
                    </span>
                    {isRunning ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!online || isBusy || isGenerating}
                        onClick={() => void handleUnload(model.name)}
                      >
                        {isBusy ? (
                          <LoaderCircleIcon className="size-3.5 animate-spin" />
                        ) : (
                          <SquareIcon className="size-3.5" />
                        )}
                        Stop
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!online || isBusy || isGenerating}
                        onClick={() => void handleLoad(model.name)}
                      >
                        {isBusy ? (
                          <LoaderCircleIcon className="size-3.5 animate-spin" />
                        ) : (
                          <PlayIcon className="size-3.5" />
                        )}
                        Run
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!online}
                      onClick={() => setSelectedModel(model.name)}
                      className={cn(
                        selectedModel === model.name && "bg-muted"
                      )}
                    >
                      Use
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              {isLoading
                ? "Loading models…"
                : online
                  ? "No models found"
                  : "Ollama is offline"}
            </p>
          </div>
        )}
      </DashboardPanel>

      <DashboardPanel
        title="Run prompt"
        description="Send a prompt to a selected model (keeps it loaded)"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="ollama-model" className="text-muted-foreground">
              Model
            </Label>
            <select
              id="ollama-model"
              className="h-8 min-w-48 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              value={selectedModel}
              disabled={!online || isGenerating || !data?.models?.length}
              onChange={(event) => setSelectedModel(event.target.value)}
            >
              {(data?.models ?? []).map((model) => (
                <option key={model.name} value={model.name}>
                  {model.name}
                  {running.has(model.name) ? " (running)" : ""}
                </option>
              ))}
            </select>
            {messages.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto text-muted-foreground"
                disabled={isGenerating}
                onClick={() => setMessages([])}
              >
                Clear
              </Button>
            )}
          </div>

          <div
            className="flex max-h-[32rem] min-h-48 flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-background/40 p-4"
            aria-live="polite"
          >
            {messages.length === 0 && !isGenerating ? (
              <div className="m-auto max-w-sm text-center">
                <BotIcon
                  className="mx-auto mb-2 size-8 text-chart-2"
                  aria-hidden
                />
                <p className="text-sm font-medium">Ask your local model</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Each prompt is sent on its own, without earlier messages. The
                  first load of a large model can take a minute or more.
                </p>
              </div>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    "flex max-w-[85%] flex-col gap-1",
                    message.role === "user" ? "self-end items-end" : "self-start"
                  )}
                >
                  <span className="px-1 font-mono text-[10px] text-muted-foreground">
                    {message.role === "user" ? "You" : message.model}
                  </span>
                  <div
                    className={cn(
                      "rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
                      message.role === "user"
                        ? "rounded-br-md bg-primary text-primary-foreground"
                        : "rounded-bl-md bg-muted text-foreground"
                    )}
                  >
                    {message.content}
                  </div>
                </div>
              ))
            )}
            {isGenerating && (
              <div className="flex items-center gap-2 self-start rounded-2xl rounded-bl-md bg-muted px-4 py-2.5 text-sm text-muted-foreground">
                <LoaderCircleIcon className="size-4 animate-spin" />
                Thinking…
              </div>
            )}
          </div>

          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void handleGenerate();
            }}
          >
            <Label htmlFor="ollama-prompt" className="sr-only">
              Prompt
            </Label>
            <textarea
              id="ollama-prompt"
              rows={2}
              value={prompt}
              disabled={!online || isGenerating}
              placeholder="Ask the model something… (Enter to send, Shift+Enter for a new line)"
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleGenerate();
                }
              }}
              className="min-h-11 flex-1 resize-none rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
            />
            <Button
              type="submit"
              size="icon-lg"
              aria-label="Send prompt"
              className="size-11 rounded-xl"
              disabled={
                !online ||
                isGenerating ||
                !selectedModel ||
                !prompt.trim() ||
                busyModel !== null
              }
            >
              {isGenerating ? (
                <LoaderCircleIcon className="animate-spin" />
              ) : (
                <SendIcon />
              )}
            </Button>
          </form>
        </div>
      </DashboardPanel>

      <OllamaApiKeysPanel models={(data?.models ?? []).map((model) => model.name)} />

      <DashboardPanel title="Running Models" description="Currently loaded in memory">
        {data?.runningModels && data.runningModels.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {data.runningModels.map((model) => (
              <div key={model} className="flex items-center gap-1.5">
                <Badge variant="secondary">{model}</Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={!online || busyModel === model || isGenerating}
                  onClick={() => void handleUnload(model)}
                >
                  Stop
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20">
            <p className="text-xs text-muted-foreground">
              {online ? "No models currently running" : "Ollama unavailable"}
            </p>
          </div>
        )}
      </DashboardPanel>

      <div className="flex items-center gap-2">
        <StatusIndicator
          status={online ? "healthy" : "critical"}
          label={online ? "Online" : "Offline"}
        />
      </div>
    </div>
  );
}
