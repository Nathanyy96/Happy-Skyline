const { createStore } = require("./save-service.cjs");
const { createServer } = require("./server.cjs");
createServer({ store: createStore(":memory:") }).listen(5174, "127.0.0.1", () =>
  console.log(
    "Integration preview: http://127.0.0.1:5174 (memory-only database)",
  ),
);
