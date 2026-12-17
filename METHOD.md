# The RZero method

The user's own spec. The app implements this; nothing more. Read top-down. Execute bottom-up. Make progress. Reset daily.

## 1. Objective

- Minimise resistance to doing meaningful work.
- Separate critical obligations from discretionary work.
- Capture everything without committing to everything.
- Prioritise through intuition rather than scoring.
- Maintain a fresh, relevant list each day.
- The objective is progress, not an empty list.

## 2. Daily list

- Each day has its own list.
- The list has two sections: critical tasks, general tasks.
- Critical tasks appear at the top. General tasks appear below.
- New general tasks are appended to the bottom.
- Tasks are not ranked by importance.

## 3. Critical tasks

- A task is critical if:
  - it has a fixed execution time today,
  - it must be completed today, or
  - work must begin or continue today to meet a future deadline.
- Having a future deadline does not automatically make a task critical.
- Critical tasks take precedence over general tasks.
- Critical status is reassessed each day.
- Critical tasks cannot automatically retire.

## 4. General tasks

- A general task can represent any intended action.
- Ideas, aspirations and potential activities are permitted.
- Tasks can vary considerably in size.
- No estimated duration, deadline or priority score is required.
- Adding a task does not constitute a commitment.

## 5. Projects

- A project is a task containing subtasks.
- Projects may contain numerous subtasks.
- Subtasks can be added, rewritten or completed.
- Projects may contain dependencies and blockers. The list does not attempt to manage them.
- Detailed planning occurs when working on the project.
- Progress does not require completing the entire project.
- Projects follow the same lifecycle as general tasks.

## 6. Daily review

- Review the critical section. Add newly critical tasks. Return non-critical tasks to the general list.
- Read the general list from top to bottom. Consider every task.
- Mark tasks for which there is little or no emotional resistance.
- Consider perceived importance and available energy.
- Do not force a selection.
- Complete the scan before beginning execution.

## 7. Execution

- Address critical tasks as required.
- Execute marked general tasks from bottom to top. Unmarked tasks are skipped.
- Work on one task at a time.
- A task does not need to be completed in one session. Meaningful partial progress is acceptable.
- Once the marked tasks are addressed, repeat the scan.
- New critical obligations can interrupt execution.
- Stop when appropriate, regardless of remaining tasks.

## 8. Task completion

- Fully completed tasks are marked as complete. They remain visible in the day's record and are not carried forward.
- Partially completed tasks are marked as worked on.
- Rewrite partially completed tasks to describe the remaining work, and append the rewritten task to the bottom of the active list.
- Preserve the original task in the day's record.
- Never carry forward work that has already been completed.

## 9. Daily rollover

- Generate a new list for each day.
- Copy forward unfinished, active tasks, preserving their relative order.
- Carry forward rewritten tasks instead of their originals.
- Exclude completed and retired tasks.
- Reassess critical status.
- Clear previous task selection marks.
- Preserve historical daily lists.

## 10. Retirement

- Track how long a task remains without meaningful progress.
- Tasks exceeding a configurable inactivity period are retired.
- Retirement is a soft delete: excluded from rollover, still searchable and accessible.
- Retired tasks can be restored at any time; restored tasks are appended to the active list.
- Retirement carries no negative connotation.
- Meaningful progress resets the inactivity period.

## 11. Design constraints

- No mandatory prioritisation. No artificial deadlines. No dependency management.
- No productivity scores. No completion quotas.
- Minimal administrative overhead.
- The list must remain easy to read and modify.
- The system serves the user, not the reverse.
