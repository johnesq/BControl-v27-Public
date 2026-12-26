const mongoose = require("mongoose");

const CentralSchema = new mongoose.Schema({
  createdAt: { type: Date, required: true },
  ip_address: { type: String, required: true },
  client_id: { type: String, required: true },
  central_id: { type: String, required: true, unique: true },
  alias: { type: String },
});
module.exports = mongoose.model("Centrales", CentralSchema);
