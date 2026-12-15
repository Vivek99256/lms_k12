/**
 * Suggested requirements for a project, so a person who is unsure what to type can start from a good example.
 *
 * Deterministic on purpose: no model is called and nothing is sent anywhere. The project's own name and key choose which
 * module's suggestions to lead with; every suggestion is plain text the person can edit before anything is analysed.
 */

export interface DevSuggestion {
  title: string;
  body: string;
}

export interface SuggestProject {
  name: string;
  project_key: string;
}

const MODULES: Array<{ match: RegExp; label: string; items: DevSuggestion[] }> = [
  {
    match: /inventor|stock|store/i,
    label: 'Inventory',
    items: [
      { title: 'Low-stock warning', body: 'Show a red badge on the Inventory dashboard when an item’s quantity is below its reorder level. Items with no reorder level should show a grey “not set” badge instead.' },
      { title: 'Stock movement export', body: 'Add an Export button to the stock movement list that downloads the rows currently shown as a CSV file, including the filters applied.' },
    ],
  },
  {
    match: /fee|payment|account/i,
    label: 'Fees',
    items: [
      { title: 'Overdue fees summary card', body: 'Add a card to the Fees dashboard showing the number of students with overdue fees and the total amount outstanding, linking to the existing arrears list.' },
      { title: 'Receipt reprint button', body: 'Add a Reprint button to each fee receipt in the student fee history that opens the same receipt in a printable view.' },
    ],
  },
  {
    match: /attend/i,
    label: 'Attendance',
    items: [
      { title: 'Consecutive absence highlight', body: 'In the daily attendance list, highlight any student who has been absent three or more days in a row, and show the number of days.' },
      { title: 'Attendance export by class', body: 'Add an Export button to the class attendance report that downloads the visible rows as a CSV file.' },
    ],
  },
  {
    match: /exam|assess|question|paper/i,
    label: 'Exam',
    items: [
      { title: 'Question paper question count', body: 'Show the total number of questions and total marks at the top of the question paper preview, and warn when the marks do not add up to the paper total.' },
      { title: 'Result list sorting', body: 'Allow sorting the exam result list by obtained marks and by name, keeping the current filters.' },
    ],
  },
  {
    match: /admission|enquir|applicant/i,
    label: 'Admission',
    items: [
      { title: 'Stuck application flag', body: 'In the admission list, flag applications that have stayed in the same stage for more than seven days, with the number of days shown.' },
    ],
  },
  {
    match: /transport|route|vehicle|bus/i,
    label: 'Transport',
    items: [
      { title: 'Route occupancy indicator', body: 'On the route list, show seats used out of seats available for each vehicle and mark routes that are over capacity.' },
    ],
  },
  {
    match: /teach|learn|lms|course|content/i,
    label: 'Teach/Learn',
    items: [
      { title: 'Chapter content status chips', body: 'On the chapter list, show small chips for which resources exist (presentation, revision notes, classroom activity, remedial class, assessment) so teachers can see what is missing.' },
    ],
  },
];

const GENERAL = (p: SuggestProject): DevSuggestion[] => [
  { title: `Improve the ${p.name} list screen`, body: `On the main list screen of ${p.name}, add a search box that filters the rows as you type, and keep the current page size and sorting.` },
  { title: `Add an export to ${p.name}`, body: `Add an Export button to ${p.name} that downloads the rows currently shown as a CSV file, including any filters applied. It should not change any data.` },
  { title: `Clearer empty and error messages in ${p.name}`, body: `Where ${p.name} shows a blank area or a generic error, replace it with a short message that says what happened and what the user can do next.` },
];

/** Up to four suggestions, the project’s own module first, then general ones. Never empty. */
export function suggestRequirements(project: SuggestProject | null | undefined): DevSuggestion[] {
  if (!project) return [];
  const text = `${project.name} ${project.project_key}`;
  const own = MODULES.filter((m) => m.match.test(text)).flatMap((m) => m.items);
  const seen = new Set<string>();
  return [...own, ...GENERAL(project)].filter((s) => (seen.has(s.title) ? false : (seen.add(s.title), true))).slice(0, 4);
}
