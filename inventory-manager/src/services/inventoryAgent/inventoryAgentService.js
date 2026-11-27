import { createGuardrailsService } from '../guardrails.js';
import { buildInventorySystemPrompt } from './prompt.js';
import { formatInventoryReply, requiredStatusCalls } from './formatReply.js';
export function createInventoryAgentService({ agentRunner, tools, model, env = process.env, guardrails = createGuardrailsService() }) {
  return {
    id: 'inventory_agent', name: 'Inventory Agent',
    get model() { return model || env.INVENTORY_MODEL; },
    async handleQuery(query, history, { onStatus = () => {}, onTool, signal } = {}) {
      const input = guardrails.validateInput(query);
      const cleanHistory = guardrails.sanitizeHistory(history);
      const currentModel = model || env.INVENTORY_MODEL;
      if (!currentModel) throw new Error('Set INVENTORY_MODEL in the root .env.');
      await onStatus({ state: 'active', agent: this.name, model: currentModel, label: `${this.name} - ${currentModel}` });
      const executed = [];
      const result = await agentRunner.run({ model: currentModel, systemPrompt: buildInventorySystemPrompt(), query: input, history: cleanHistory, tools, signal,
        requiredToolCalls: requiredStatusCalls(input),
        onTool: async (event) => { executed.push(event); await onTool?.(event); }
      });
      return { ...result, reply: formatInventoryReply(executed) || result.reply };
    }
  };
}
