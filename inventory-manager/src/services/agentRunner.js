import { MAX_TOOL_ROUNDS } from './guardrails.js';
export function createAgentRunnerService({ ollamaService }) {
  return {
    async run({ model, systemPrompt, query, history = [], tools, allowedTools, toolTemperature = 0, replyTemperature = 0.25, shortCircuit, requiredToolCalls = [], noToolReply, onTool = () => {}, signal }) {
      const messages = [{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: query }];
      const toolsUsed = [];
      const executedToolResults = [];
      const conversationFallback = 'I can help with this store’s inventory. What would you like to check?';
      if (Array.isArray(allowedTools) && allowedTools.length === 0) {
        const message = await ollamaService.chat({ messages, modelOverride: model, temperature: replyTemperature, signal });
        const reply = typeof message.content === 'string' ? message.content.trim() : '';
        return { reply: message.tool_calls?.length || !reply || /^(?:```|[\[{])/.test(reply) ? conversationFallback : reply, toolsUsed };
      }
      const handlers = Object.fromEntries(Object.entries(tools.handlers).filter(([name]) => !allowedTools || allowedTools.includes(name)));
      const definitions = allowedTools ? tools.definitions.filter((tool) => allowedTools.includes(tool.function.name)) : tools.definitions;
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const message = await ollamaService.chat({ messages, tools: definitions, modelOverride: model, temperature: toolTemperature, signal });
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
        if (calls.length > 10) return { reply: 'Too many tool calls were requested. Please narrow your question.', toolsUsed };
        messages.push({ ...message, role: 'assistant', tool_calls: calls });
        for (const call of calls) {
          const name = call?.function?.name;
          if (!Object.hasOwn(handlers, name)) return { reply: 'An unsupported tool was requested. Please try an inventory question.', toolsUsed };
          let args;
          try {
            args = typeof call.function.arguments === 'string' ? JSON.parse(call.function.arguments) : call.function.arguments;
            if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Invalid arguments');
          } catch { return { reply: 'The model supplied invalid tool arguments. Please rephrase your question.', toolsUsed }; }
          const result = await handlers[name](args, { signal });
          toolsUsed.push(name);
          executedToolResults.push({ name, result });
          await onTool({ name, result });
          messages.push({ role: 'tool', tool_name: name, content: JSON.stringify(result) });
        }
        if (typeof shortCircuit === 'function') {
          const reply = await shortCircuit(executedToolResults);
          if (typeof reply === 'string' && reply.trim()) return { reply, toolsUsed, shortCircuited: true };
        }
        const answer = await ollamaService.chat({ messages, modelOverride: model, temperature: replyTemperature, signal });
        if (!answer.tool_calls?.length) {
          const reply = typeof answer.content === 'string' ? answer.content.trim() : '';
          return { reply: reply || 'The model returned no answer. Please try again.', toolsUsed };
        }
        if (answer.tool_calls.some((call) => !Object.hasOwn(handlers, call?.function?.name))) return { reply: 'An unsupported tool was requested. Please try an inventory question.', toolsUsed };
        // Reply-pass arguments are never executed. A further selection must use temperature 0.
        if (round + 1 < MAX_TOOL_ROUNDS) messages.push({ role: 'system', content: 'If more data is necessary, select the additional tools needed to finish the request. Reuse the existing results otherwise.' });
      }
      return { reply: 'The tool limit was reached. Please narrow your inventory question.', toolsUsed };
    }
  };
}
