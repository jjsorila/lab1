export const MAX_INPUT_LENGTH = 1000;
export const MAX_HISTORY_MESSAGES = 8;
export const MAX_TOOL_ROUNDS = 2;
const clean = (value) => value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim();
export function createGuardrailsService() {
  return {
    validateInput(query) {
      if (typeof query !== 'string') throw Object.assign(new Error('Enter a message.'), { status: 400 });
      const value = clean(query);
      if (!value) throw Object.assign(new Error('Enter a message.'), { status: 400 });
      if (value.length > MAX_INPUT_LENGTH) throw Object.assign(new Error('Messages must be 1000 characters or fewer.'), { status: 400 });
      return value;
    },
    sanitizeHistory(history) {
      if (!Array.isArray(history)) return [];
      return history.filter((message) => message && ['user', 'assistant'].includes(message.role) && typeof message.content === 'string' && clean(message.content))
        .slice(-MAX_HISTORY_MESSAGES).map(({ role, content }) => ({ role, content: clean(content).slice(0, MAX_INPUT_LENGTH) }));
    }
  };
}
