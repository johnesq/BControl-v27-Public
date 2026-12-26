const mongoose = require("mongoose");
const passportLocalMongoose = require("passport-local-mongoose");

const UserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  //client_id es el identificador de cliente debe ser 3 bytes hexadecimal.
  client_id: { type: String, required: true },
  company: { type: String },
  phone: { type: Array, required: true },
  role: { type: String, required: true },
  license_acquired: { type: Date, required: true },
  license_days: { type: Number, required: true },
});

// Export Model
UserSchema.plugin(passportLocalMongoose);
module.exports = mongoose.model("User", UserSchema);
