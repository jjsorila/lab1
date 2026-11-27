import { createApp } from './app.js';
import { createOllamaService } from './services/ollamaService.js';
import { createInventoryClientService } from './services/inventoryClientService.js';
import { createInventoryTools } from './tools/inventoryTools.js';
import { createAgentRunnerService } from './services/agentRunner.js';
import { createInventoryAgentService } from './services/inventoryAgent/inventoryAgentService.js';
const agent = createInventoryAgentService({ agentRunner: createAgentRunnerService({ ollamaService: createOllamaService() }), tools: createInventoryTools({ inventoryClient: createInventoryClientService() }) });
const server = createApp({ agent }).listen(Number(process.env.INVENTORY_MANAGER_PORT || 4002), '127.0.0.1', () => console.log('Inventory manager ready.'));
process.on('SIGINT', () => server.close()); process.on('SIGTERM', () => server.close());
