const mongoose = require("mongoose");

const EventSchema = new mongoose.Schema({
  timestamp: { type: String, required: true },
  description: { type: String, required: true },
  ip_address: { type: String, required: true },
  client_id: { type: String, required: true },
  central_id: { type: String, required: true },
  alias: { type: String, default: "alias central" },
});

module.exports = mongoose.model("Event", EventSchema);
