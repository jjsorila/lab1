import { createGuardrailsService } from '../guardrails.js';
import { buildInventorySystemPrompt } from './prompt.js';
import { formatInventoryReply } from './formatReply.js';
import { createInventoryQueryPolicyService } from './queryPolicy.js';
export function createInventoryAgentService({ agentRunner, tools, model, env = process.env, allowSuppliers = false, queryPolicy = createInventoryQueryPolicyService({ allowSuppliers }), guardrails = createGuardrailsService({ allowSuppliers, queryPolicy }) }) {
  return {
    id: 'inventory_agent', name: 'Inventory Agent',
    get model() { return model || env.INVENTORY_MODEL; },
    async handleQuery(query, history, { onStatus = () => {}, onTool, signal } = {}) {
      const input = guardrails.validateInput(query);
      const cleanHistory = guardrails.sanitizeHistory(history);
      const policy = guardrails.evaluateQuery(input);
      if (policy.reply) return { reply: policy.reply, toolsUsed: [] };
      const currentModel = model || env.INVENTORY_MODEL;
      if (!currentModel) throw new Error('Set INVENTORY_MODEL in the root .env.');
      await onStatus({ state: 'active', agent: this.name, model: currentModel, label: `${this.name} - ${currentModel}` });
      const executed = [];
      try {
        const conversational = policy.mode === 'conversation';
        const render = (results) => formatInventoryReply(results, { query: input });
        const result = await agentRunner.run({ model: currentModel, systemPrompt: buildInventorySystemPrompt({ conversational }), query: input, history: conversational ? [] : cleanHistory, tools: guardrails.scopeTools(tools, policy), signal,
          allowedTools: policy.allowedTools, toolTemperature: 0, replyTemperature: policy.replyTemperature ?? 0.25,
          shortCircuit: conversational ? undefined : render,
          requiredToolCalls: policy.requiredToolCalls, noToolReply: policy.noToolReply,
          onTool: async (event) => { executed.push(event); await onTool?.(event); }
        });
        return { ...result, reply: conversational ? result.reply : render(executed) || result.reply };
      } catch (error) {
        if (signal?.aborted) throw error;
        return { reply: 'Live inventory data is unavailable right now. Please try again.', toolsUsed: executed.map(({ name }) => name) };
      }
    }
  };
}
