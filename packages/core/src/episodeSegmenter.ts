import type { Episode, Event } from "./schemas.js";

export interface SegmenterOptions {
  segmenterVersion: string;
  createId: () => string;
  timeGapMs?: number;
}

export function segmentEventsIntoEpisodes(
  events: Event[],
  options: SegmenterOptions,
): Episode[] {
  if (events.length === 0) return [];
  const sorted = [...events].sort(
    (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp),
  );
  const episodes: Episode[] = [];
  let current: Event[] = [];
  for (const event of sorted) {
    if (current.length > 0) {
      const reason = detectBoundary(
        current,
        event,
        options.timeGapMs ?? 30 * 60 * 1000,
      );
      if (reason) {
        // boundary_reason records why THIS episode ended (the cut between
        // `current` and `event`), so tag the episode we just closed with it.
        episodes.push(buildEpisode(current, reason, options));
        current = [];
      }
    }
    current.push(event);
  }
  // The final episode has no trailing boundary; it ends because input ran out.
  if (current.length > 0)
    episodes.push(buildEpisode(current, "model_inferred", options));
  return mergeTinyEpisodes(episodes);
}

function detectBoundary(
  previousEvents: Event[],
  next: Event,
  timeGapMs: number,
): Episode["boundary_reason"] | null {
  const previous = previousEvents.at(-1);
  if (!previous) return null;
  if (
    previous.event_type === "compact_summary" ||
    next.event_type === "compact_summary"
  )
    return "compact_boundary";
  if (Date.parse(next.timestamp) - Date.parse(previous.timestamp) > timeGapMs)
    return "time_gap";
  if (
    previous.role === "assistant" &&
    /总结|完成|done|summary/i.test(previous.content_redacted) &&
    next.event_type === "user_message"
  ) {
    return "final_summary";
  }
  if (
    next.event_type === "user_message" &&
    isExplicitTaskSwitch(next.content_redacted)
  )
    return "task_switch";
  const recentFiles = new Set(
    previousEvents.flatMap((event) => event.metadata?.files_touched ?? []),
  );
  const nextFiles = new Set(next.metadata?.files_touched ?? []);
  if (
    recentFiles.size > 0 &&
    nextFiles.size > 0 &&
    intersectionSize(recentFiles, nextFiles) === 0
  )
    return "file_context_change";
  const trailingTools = previousEvents
    .slice(-20)
    .filter(
      (event) =>
        event.event_type === "tool_call" || event.event_type === "tool_result",
    );
  if (trailingTools.length >= 10 && next.event_type === "user_message")
    return "tool_burst_end";
  return null;
}

function segmentationConfidence(
  reason: Episode["boundary_reason"],
): Episode["segmentation_confidence"] {
  // Deterministic structural cuts are high confidence; heuristic cuts medium;
  // inferred / fuzzy file-context cuts low.
  switch (reason) {
    case "compact_boundary":
    case "explicit_user_reset":
      return "high";
    case "time_gap":
    case "final_summary":
    case "task_switch":
    case "tool_burst_end":
      return "medium";
    default:
      return "low";
  }
}

function buildEpisode(
  events: Event[],
  boundaryReason: Episode["boundary_reason"],
  options: SegmenterOptions,
): Episode {
  const first = events[0];
  if (!first) throw new Error("cannot build episode from an empty event list");
  const last = events.at(-1) ?? first;
  const userGoal =
    events.find((event) => event.event_type === "user_message")
      ?.content_redacted ?? "(no user goal)";
  const privacy = events.some((event) => event.sensitivity === "secret")
    ? "no_export"
    : events.some((event) => event.sensitivity === "high")
      ? "sensitive"
      : "normal";
  return {
    id: options.createId(),
    source: first.source,
    project_redacted: first.project_path_redacted,
    time_range: [first.timestamp, last.timestamp],
    user_goal: userGoal.slice(0, 500),
    task_type: classifyTaskType(userGoal),
    outcome: inferOutcome(events),
    event_ids: events.map((event) => event.id),
    privacy_class: privacy,
    schema_version: "1.0",
    parent_session_id: first.session_id,
    parent_episode_id: null,
    boundary_reason: boundaryReason,
    segmenter_version: options.segmenterVersion,
    segmentation_confidence: segmentationConfidence(boundaryReason),
    segment_warnings: [],
    manual_override: false,
  };
}

function mergeTinyEpisodes(episodes: Episode[]): Episode[] {
  if (episodes.length <= 1) return episodes;
  const out: Episode[] = [];
  for (const episode of episodes) {
    const previous = out.at(-1);
    if (previous && episode.event_ids.length < 3) {
      previous.event_ids.push(...episode.event_ids);
      previous.time_range = [previous.time_range[0], episode.time_range[1]];
      previous.segment_warnings.push("merged tiny episode");
    } else {
      out.push(episode);
    }
  }
  return out;
}

function classifyTaskType(goal: string): Episode["task_type"] {
  const text = goal.toLowerCase();
  if (/调研|research|来源|联网/.test(text)) return "research";
  if (/发布|release|打包|deploy|上线/.test(text)) return "release";
  if (/review|审查|复审/.test(text)) return "review";
  if (/debug|修复|报错|bug/.test(text)) return "debug";
  if (/设计|ui|视觉|figma/.test(text)) return "design";
  if (/文档|doc|markdown|报告/.test(text)) return "doc";
  if (/运维|ops|服务器|日志/.test(text)) return "ops";
  if (/代码|实现|改|重构|test|build/.test(text)) return "code";
  return "unknown";
}

function inferOutcome(events: Event[]): Episode["outcome"] {
  if (
    events.some(
      (event) =>
        event.metadata?.is_error ||
        event.tool_result_summary?.output_class === "test_failure",
    )
  )
    return "failure";
  if (
    events.some(
      (event) =>
        event.tool_result_summary?.output_class === "test_pass" ||
        event.tool_result_summary?.output_class === "build_ok",
    )
  ) {
    return "success";
  }
  return "unknown";
}

function isExplicitTaskSwitch(text: string): boolean {
  return /^(另一个|换个|接下来|新任务|另外|现在)(任务|问题|需求)?/.test(
    text.trim(),
  );
}

function intersectionSize<T>(a: Set<T>, b: Set<T>): number {
  let count = 0;
  for (const item of a) if (b.has(item)) count += 1;
  return count;
}
