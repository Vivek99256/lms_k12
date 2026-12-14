/** The plain-language "what is this tab, and what should I expect" panels for the two tool-heavy tabs. */

export function McpToolsIntro() {
  return (
    <details open className="rounded-lg border border-border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-card-foreground">Why this tab exists, and what to expect</summary>
      <div className="mt-2 space-y-2 text-xs leading-5 text-muted-foreground">
        <p>
          AI agents must not reach into the school system any way they like. The <b>central MCP tool server</b> is the one controlled door:
          each action is a named, versioned <b>tool</b> with a schema, a permission, a tenant scope and an audit record. The orchestrator may
          use only a short <b>allow-list</b> of them, and anything that writes is limited to approved <b>sandbox</b> targets and waits for your
          approval.
        </p>
        <p>
          <b>Which modules use it:</b> orchestration (agent lists and run status) and GitHub (repository, pull requests, files, comments). The
          other published tools belong to modules such as Academics and are deliberately not allowed for this pilot.
        </p>
        <p>
          <b>How to use it:</b> 1) press Load tools. 2) Pick a read tool such as <code>orchestration.agents</code> and Run: you should see
          Completed, its result, the steps and an audit row. 3) A bad input fails as Invalid with no audit call row. 4) A GitHub write is
          denied unless the repository is an approved sandbox. Every run is a real call to the real tool server; only GitHub itself is not
          configured here yet.
        </p>
      </div>
    </details>
  );
}

export function DevIntro() {
  return (
    <details open className="rounded-lg border border-border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold text-card-foreground">What Autonomous Development does, and who decides</summary>
      <div className="mt-2 space-y-2 text-xs leading-5 text-muted-foreground">
        <p>
          <b>What:</b> you describe a change in plain words (a requirement). Development agents read it, ask clarifying questions if it is
          vague, analyse it against the project, and propose a plan of ordered tasks.
        </p>
        <p>
          <b>Why:</b> to turn a written request into a reviewable task plan in minutes, with a record of who asked, what was planned and who
          approved it.
        </p>
        <p>
          <b>Automatic:</b> analysis, clarifying questions, drafting the plan, ordering tasks, recording every step. <b>Needs your approval:</b>{' '}
          accepting the plan and any sensitive change. It works in a sandbox: no commit, push or deployment happens from here.
        </p>
        <p>
          <b>If it says “switched off”:</b> the feature flag is off on the backend. That is a safe default, not an error.
        </p>
      </div>
    </details>
  );
}
