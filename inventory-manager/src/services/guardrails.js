import { createInventoryQueryPolicyService } from './inventoryAgent/queryPolicy.js';

export const MAX_INPUT_LENGTH = 1000;
export const MAX_HISTORY_MESSAGES = 8;
export const MAX_TOOL_ROUNDS = 2;
const clean = (value) => value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim();
export function createGuardrailsService({ queryPolicy = createInventoryQueryPolicyService() } = {}) {
  return {
    validateInput(query) {
      if (typeof query !== 'string') throw Object.assign(new Error('Enter a message.'), { status: 400 });
      const value = clean(query);
      if (!value) throw Object.assign(new Error('Enter a message.'), { status: 400 });
      if (value.length > MAX_INPUT_LENGTH) throw Object.assign(new Error('Messages must be 1000 characters or fewer.'), { status: 400 });
      return value;
    },
    evaluateQuery(query) {
      const simple = clean(query).replace(/[.!?,]+$/g, '').trim().replace(/\s+/g, ' ');
      if (/^(hi|hello|hey|good (morning|afternoon|evening))( there)?$/i.test(simple)) {
        return { reply: 'Hello! I can help you check game stock, prices, and availability.', allowedTools: [] };
      }
      if (/^(thanks( a lot)?|thank you( very much)?|many thanks)$/i.test(simple)) {
        return { reply: 'You’re welcome! Let me know if you need another inventory check.', allowedTools: [] };
      }
      const policy = queryPolicy.evaluate(query);
      return { ...policy, allowedTools: policy.names || [] };
    },
    scopeTools(tools, policy) {
      return queryPolicy.scopeTools(tools, policy.allowedTools, policy.requiredToolCalls);
    },
    sanitizeHistory(history) {
      if (!Array.isArray(history)) return [];
      return history.filter((message) => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string' && clean(message.content))
        .slice(-MAX_HISTORY_MESSAGES).map(({ role, content }) => ({ role, content: clean(content).slice(0, MAX_INPUT_LENGTH) }));
    }
  };
}
