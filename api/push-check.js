const { queue, configuration, tick } = require("../lib/push.cjs");
module.exports = queue.handleNodeCallback(
  async message => tick(message, configuration()),
  {retry:(_, meta) => meta.deliveryCount >= 3 ? {acknowledge:true} : {afterSeconds:20}},
);
