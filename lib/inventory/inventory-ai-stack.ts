'use client';

/**
 * The Inventory module's AI Stack declaration.
 *
 * See `lib/exam/exam-ai-stack.ts` for what a descriptor is and what it is not. Nothing
 * here is a record.
 *
 * THE STOCK COLUMN IS NOT A STOCK BALANCE, AND THAT SHAPES EVERY TAB
 *
 * `inventory_item_master.opening_stock` is set when an item is created, INCREASED by a
 * direct purchase, and never decreased when stock is issued. Tracing every write to it in
 * the controllers confirms it: `inventory_item_direct_purchaseController` adds to it,
 * `requisitionApprovedController` only reads it, and nothing subtracts.
 *
 * So it systematically overstates what is on the shelf, by more the more has been issued —
 * and "which items are low on stock" and "what is out of stock", the two questions anybody
 * asks an inventory system, cannot be answered from this schema at all.
 *
 * Every published Inventory prompt therefore forbids the words in stock, out of stock, low
 * on stock, sufficient and running out, forbids recommending an order quantity, and
 * forbids subtracting the approved-for-issue figure from the stock figure and calling the
 * result a stock count. What the tabs report instead is `recorded_stock` under that name,
 * beside the reorder level and the quantity requisitions have approved.
 *
 * Both published prompts carry `requires_review` — the only module in this batch that
 * does. Somebody orders stock on this output, or decides not to.
 */

import type { AiStackModule } from '@/app/_components/ai-stack/ai-stack-module';

export const INVENTORY_MODULE_KEY = 'inventory';

/** The route the Inventory AI Stack reports itself as when it builds a report. */
export const INVENTORY_AI_STACK_ROUTE = '/modules/inventory/ai-stack';

export const INVENTORY_AI_STACK: AiStackModule = {
  key: INVENTORY_MODULE_KEY,
  menuSlug: 'inventory',
  label: 'Inventory',
  records: 'inventory items',
  record: 'inventory item',
  route: INVENTORY_AI_STACK_ROUTE,
  subjectEntityKey: 'inventory_item',

  copy: {
    centralRisk:
      'this estate keeps no running stock balance. The stock column is increased by a purchase and never decreased when stock is issued, so it overstates what is on the shelf and by more the more has gone out. Every published Inventory prompt forbids saying an item is in stock, out of stock, low or sufficient, forbids recommending an order quantity, and forbids subtracting the approved-for-issue figure from it and calling the result a count. The vendor record holds bank, PAN and registration details that no tool here can return.',
    policyNamePlaceholder: 'Inventory stock reporting policy',
    promptSystemDefault:
      'You summarise an inventory item master for a school store. Use only the items you are given. THIS SYSTEM KEEPS NO RUNNING STOCK BALANCE: the recorded stock figure is increased by a purchase and never decreased when stock is issued, so it overstates what is on the shelf. Never say an item is in stock, out of stock, low or sufficient, and never recommend an order quantity. `at_or_below_minimum` compares that same unreconciled figure to the recorded reorder level and means only that.',
    reportCanPrint: 'the items, categories and recorded figures come from the item master itself rather than from a model.',
    groundedOn: 'the item records above, which is the stronger ground of the two.',
    capabilityAgent:
      'No agent manifest is bound to Inventory, so nothing here opens a case or raises a requisition. The tool agents on the Automations tab still read the item master, the requisitions and the purchase orders.',
    capabilityWorkflow:
      'No workflow is bound to Inventory. Approving a requisition or a purchase order stays a person’s act on the inventory screens — and it has to, because nothing here can tell them what is actually in the store.',
  },

  report: {
    defaultDataSource: 'inventory.items',
    // Exactly the arguments `inventory.items` accepts, from the tool's own schema.
    filters: [
      { key: 'category_id', label: 'Category id', kind: 'number', placeholder: 'all' },
      { key: 'sub_category_id', label: 'Sub-category id', kind: 'number', placeholder: 'all' },
      { key: 'item_type_id', label: 'Item type id', kind: 'number', placeholder: 'all' },
      { key: 'at_or_below_minimum_only', label: 'Only items at or below the recorded reorder level', kind: 'boolean', defaultValue: false, hint: 'Compares the recorded figure, which is not a shelf count.' },
      { key: 'search_text', label: 'Search', kind: 'text', placeholder: 'item title or description' },
      { key: 'limit', label: 'Rows', kind: 'number', defaultValue: '200' },
    ],
    operation: 'inventory_item_report',
    emptyNote:
      'No inventory items matched those filters, so no report was created. A category with nothing in it returns nothing rather than the whole item master.',
  },

  presets: [
    {
      name: 'Inventory Data Reader',
      description:
        'Step 1 of the Inventory pipeline. Reads the inventory exactly as the Inventory module holds it: the item register, and this year\'s requisitions, purchase orders, quotations and receipts, with the vendors and their status. Changes nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items', 'inventory.requisitions', 'inventory.purchase_orders'],
      instructions:
        'Read only. Hand off: Agent 2 receives every item, requisition and purchase order to check against the Knowledge Graph.',
      status: 'active',
    },
    {
      name: 'Inventory Knowledge Graph Analyst',
      description:
        'Step 2 of the Inventory pipeline. Checks that the Knowledge Graph knows the same items, categories and vendors as the database, and the links between them: which category an item is in, which vendors quoted or supplied it, and who requisitioned it. Changes nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items'],
      instructions:
        'Read only. Hand off: Agent 3 receives the register together with what the graph confirmed and what it lacks.',
      status: 'active',
    },
    {
      name: 'Inventory Validation Agent',
      description:
        'Step 3 of the Inventory pipeline. Checks the inventory records for problems a store keeper would otherwise find by hand: items with no category, duplicate items, purchase orders whose amount does not add up, decisions nobody has made, goods received beyond the order. Changes nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items'],
      instructions:
        'Read only. Hand off: Agent 4 receives the register and the problems found.',
      status: 'active',
    },
    {
      name: 'Inventory Procurement Analyst',
      description:
        'Step 4 of the Inventory pipeline. Turns the records into the procurement picture a store keeper can read: where requisitions stand, what was bought from whom, how quotations compare, and which approved requests have no purchase order yet. Changes nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items'],
      instructions:
        'Read only. Hand off: Agent 5 receives the approvals waiting, the items to order and the cheaper quotations, with Agent 3\'s problems.',
      status: 'active',
    },
    {
      name: 'Inventory Recommendation Agent',
      description:
        'Step 5 of the Inventory pipeline. Turns the inventory problems and findings into a to-do list and separates what needs a person\'s approval from what is only a suggestion. It never changes a record or sends a message. Changes nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items'],
      instructions:
        'Read only. Hand off: Agent 6 receives the recommendations and the approvals still needed.',
      status: 'active',
    },
    {
      name: 'Inventory Action Agent',
      description:
        'Step 6 of the Inventory pipeline. Does the inventory work the agents are permitted to do: queues every recommendation to the person responsible with a due date, drafts the vendor messages, and prepares every purchase decision that needs an administrator\'s approval without bypassing it. Changes no inventory record and sends nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items'],
      instructions:
        'Complete only what needs no authority. Leave approval-gated actions PENDING APPROVAL. Hand off: Agent 7 receives the actions completed, the approvals pending and the actions already decided.',
      status: 'active',
    },
    {
      name: 'Inventory Summary Agent',
      description:
        'Step 7 of the Inventory pipeline. Writes the cycle report in plain language: what was checked, what is fine, what needs attention, and what happens next. Changes nothing.',
      module: INVENTORY_MODULE_KEY,
      tools_allowed: ['inventory.items'],
      instructions:
        'Read only. Summarise only what the earlier agents returned. Do not estimate a count the run did not report.',
      status: 'active',
    },
  ],

  /** Only the agents of the working sequential pipeline: the tool agents, dashboard, run log and analysis show exactly these. */
  agentNames: ['Inventory Data Reader', 'Inventory Knowledge Graph Analyst', 'Inventory Validation Agent', 'Inventory Procurement Analyst', 'Inventory Recommendation Agent', 'Inventory Action Agent', 'Inventory Summary Agent'],

  boundAgent: null,
  noAgentReason:
    'Items, requisitions and purchase orders are readable, but the Inventory module has no agent manifest of its own. Nor would one have much to conclude: with no running stock balance recorded anywhere, an agent could not tell whether anything needs ordering.',

  operations: {
    inventory_item_report: {
      key: 'inventory_item_report',
      label: 'Inventory item report',
      capability: 'generative',
      uses: 'report_template',
      prefers: ['report', 'item'],
    },
    inventory_summary: {
      key: 'inventory_summary',
      label: 'Inventory summary',
      capability: 'generative',
      uses: 'prompt',
      prefers: ['summary'],
    },
    inventory_analysis: {
      key: 'inventory_analysis',
      label: 'Inventory analysed',
      capability: 'generative',
      uses: 'prompt',
      prefers: ['analysis'],
    },
    inventory_agent_run: {
      key: 'inventory_agent_run',
      label: 'Inventory agent run',
      capability: 'agent',
      uses: 'agent',
    },
  },
};
