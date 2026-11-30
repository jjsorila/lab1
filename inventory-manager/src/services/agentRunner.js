import { MAX_TOOL_ROUNDS } from './guardrails.js';
export function createAgentRunnerService({ ollamaService }) {
  return {
    async run({ model, systemPrompt, query, history = [], tools, shortCircuit, requiredToolCalls = [], noToolReply, onTool = () => {}, signal }) {
      const messages = [{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: query }];
      const toolsUsed = [];
      const executedToolResults = [];
      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        const message = await ollamaService.chat({ messages, tools: round < MAX_TOOL_ROUNDS ? tools.definitions : undefined, modelOverride: model, signal });
        let calls = Array.isArray(message.tool_calls) ? [...message.tool_calls] : [];
        // Required calls use the caller's exact constraints rather than model guesses.
        if (round === 0 && requiredToolCalls.length) {
          const requiredNames = new Set(requiredToolCalls.map((call) => call.function.name));
          calls = [...calls.filter((call) => !requiredNames.has(call?.function?.name)), ...requiredToolCalls];
        }
        if (!Array.isArray(calls) || !calls.length) {
          // Never pass an ungrounded model answer to the user.
          if (!toolsUsed.length) return { reply: noToolReply || 'I could not verify inventory for that request. Please ask about a game, stock status, comparison, or inventory summary.', toolsUsed };
          const reply = typeof message.content === 'string' ? message.content.trim() : '';
          return { reply: reply || 'The model returned no answer. Please try again.', toolsUsed };
        }
        if (round === MAX_TOOL_ROUNDS) return { reply: 'The tool limit was reached. Please narrow your inventory question.', toolsUsed };
        if (calls.length > 10) return { reply: 'Too many tool calls were requested. Please narrow your question.', toolsUsed };
        messages.push({ ...message, role: 'assistant', tool_calls: calls });
        for (const call of calls) {
          const name = call?.function?.name;
          if (!Object.hasOwn(tools.handlers, name)) return { reply: 'An unsupported tool was requested. Please try an inventory question.', toolsUsed };
          let args;
          try {
            args = typeof call.function.arguments === 'string' ? JSON.parse(call.function.arguments) : call.function.arguments;
            if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Invalid arguments');
          } catch { return { reply: 'The model supplied invalid tool arguments. Please rephrase your question.', toolsUsed }; }
          const result = await tools.handlers[name](args, { signal });
          toolsUsed.push(name);
          executedToolResults.push({ name, result });
          await onTool({ name, result });
          messages.push({ role: 'tool', tool_name: name, content: JSON.stringify(result) });
        }
        if (typeof shortCircuit === 'function') {
          const reply = await shortCircuit(executedToolResults);
          if (typeof reply === 'string' && reply.trim()) return { reply, toolsUsed, shortCircuited: true };
        }
      }
    }
  };
}
