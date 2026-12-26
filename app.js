const envFileName = `.env.${process.env.NODE_ENV || "dev"}`;
require("dotenv").config({ path: envFileName });
const express = require("express");
const flash = require("connect-flash");

const bodyParser = require("body-parser");
const mongoose = require("mongoose");
const session = require("express-session");
const passport = require("passport");

const cors = require("cors");
const User = require("./user");
const Event = require("./events");
const Central = require("./central");
const https = require("https");
const fs = require("fs");

const app = express();
const net = require("net");
const log4js = require("log4js");
log4js.configure({
  appenders: {
    out: { type: "stdout" },
    app: { type: "file", filename: "nfs-320-app.log" },
  },
  categories: {
    default: { appenders: ["out", "app"], level: "debug" },
  },
});
const logger = log4js.getLogger();
logger.level = "debug";

const path = require("path");

app.use(express.static(path.join(__dirname, "./public")));
app.use(express.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.json());
app.use(cors());
app.use(flash());
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 60 * 60 * 1000 }, // 1 hour
  }),
);

app.use(passport.initialize());
app.use(passport.session());
passport.use(User.createStrategy());
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

app.set("views", "public/views");
app.set("view engine", "ejs");

const uri = process.env.MONGODB_URI;

mongoose.connect(uri).catch((e) => {
  logger.debug(`Error connecting to ${uri} ${e}`);
});

app.get("/", (req, res) => {
  res.redirect("/login");
});

app.get("/login", (req, res) => {
  logger.debug(`From login`);
  res.render("login", { user: req.user, error: req.flash("error") });
});

app.get("/register", (req, res) => {
  if (req.user && req.user.role == "Admin") {
    logger.debug(`From register`);
    res.render("register", { user: req.user, error: req.flash("error") });
  } else {
    res.redirect("/login");
  }
});

app.get("/update", (req, res) => {
  if (req.user && req.user.role == "Admin") {
    res.render("update", { user: req.user, error: req.flash("error") });
  } else {
    res.redirect("/login");
  }
});

app.get("/eliminar", (req, res) => {
  if (req.user && req.user.role == "Admin") {
    res.render("eliminar", { user: req.user, error: req.flash("error") });
  } else {
    res.redirect("/login");
  }
});

app.post(
  "/login",
  passport.authenticate("local", {
    failureRedirect: "/login",
    failureFlash: true,
  }),
  function(req, res) {
    logger.debug(req.user);

    if (
      isExpired(req.user.license_acquired, new Date(), req.user.license_days)
    ) {
      return res.render("login", {
        user: req.user,
        error: "Licencia Expirada contactar: ckdevelo@gmail.com",
      });
    }

    if (req.isAuthenticated() && req.user.role == "Admin") {
      return res.render("admin");
    }

    Central.find({ client_id: req.user.client_id })
      .then((centrales) => {
        res.render("terminal", {
          user: req.user,
          events: [],
          terminals: centrales,
          endpoint: process.env.WS_ENDPOINT,
        });
      })
      .catch((err) => {
        res.render("terminal", {
          user: req.user,
          events: [],
          terminals: [],
          endpoint: process.env.WS_ENDPOINT,
        });
      });
  },
);

app.post("/register", function(req, res, next) {
  if (req.isAuthenticated() && req.user.role == "Admin") {
    const {
      username,
      password,
      phone,
      company,
      client_id,
      role,
      license_days,
    } = req.body;
    logger.debug("Creating user");
    User.register(
      new User({
        username: username,
        client_id: client_id,
        company: company,
        phone: phone.split(","),
        role: role,
        license_days: license_days,
        active: false,
        license_acquired: new Date(),
      }),
      password,
      function(err) {
        if (err) {
          logger.debug(`${err}`);
          if (err.code === 11000) {
            res.render("register", {
              error: `Usuario o ID de cliente ya existe`,
            });
          } else {
            res.render("register", { error: "Error al crear usuario" });
          }
        } else {
          logger.debug(`redirecting to login from register, ok registering `);
          res.redirect("/login");
        }
      },
    );
  } else {
    logger.debug(`redirecting to login from register not admin `);
    res.redirect("/login");
  }
});

app.post("/eliminar", function(req, res, next) {
  if (req.isAuthenticated() && req.user.role == "Admin") {
    const cData = { username: req.body.username };
    User.deleteOne(cData)
      .then((result) => {
        if (result == null) {
          res.render("eliminar", {
            error: `Usuario ${cData.username} no existe`,
          });
        } else {
          logger.debug(`Updating user: ${result}`);
          res.render("eliminar", {
            error: `Usuario ${cData.username} Eliminado`,
          });
        }
      })
      .catch((error) => {
        logger.debug(`error Updating user: ${error}`);
        res.render("eliminar", {
          error: "Hubo un problema borrando al usuario, intente nuevamente",
        });
      });
  } else {
    res.redirect("/login");
  }
});

app.post("/update", function(req, res, next) {
  if (req.isAuthenticated() && req.user.role == "Admin") {
    const uData = {
      password: req.body.password,
      phone: req.body.phone.split(","),
      client_id: req.body.client_id,
      role: req.body.role,
      license_acquired: new Date(),
      license_days: req.body.license_days,
    };
    const cData = { username: req.body.username };
    User.findByUsername(cData.username).then((user) => {
      if (user) {
        user.setPassword(req.body.password, function() {
          user.save();
          const updateUser = User.findOneAndUpdate(cData, uData, { new: true })
            .then((result) => {
              if (result == null) {
                res.render("update", {
                  error: `Usuario ${cData.username} no existe`,
                });
              } else {
                logger.debug(`Updating user: ${result}`);
                res.render("update", {
                  error: "Datos de usuario actualizados",
                });
              }
            })
            .catch((error) => {
              logger.debug(`error Updating user: ${error}`);
              res.render("update", {
                error:
                  "Hubo un problema actualizando el usuario, intente nuevamente",
              });
            });
        });
      } else {
        res.render("update", { error: `Usuario ${cData.username} no existe` });
      }
    });
  } else {
    res.redirect("/login");
  }
});

app.get("/logout", function(req, res, next) {
  res.cookie("cookie", "", {
    expireIn: new Date(Date.now()),
  });
  req.logout(function(err) {
    if (err) return next(err);
    delete req.user;
    res.redirect("/");
  });
});

app.post("/events", function(req, res) {
  if (req.isAuthenticated()) {
    logger.debug("Calling /events: " + req.body.client_id);
    if (req.body.limit) {
      Event.find({ client_id: req.body.client_id })
        .sort({ _id: -1 })
        .limit(req.body.limit)
        .then((evs) => {
          res.send(JSON.stringify(evs));
        })
        .catch((err) => {
          res.send({ error: `${err}` });
        });
    } else {
      Event.find({ client_id: req.body.client_id })
        .sort({ _id: -1 })
        .then((evs) => {
          res.send(JSON.stringify(evs));
        })
        .catch((err) => {
          res.send({ error: `${err}` });
        });
    }
  }
});

app.post("/centrales", function(req, res) {
  var request = require("request");
  if (req.isAuthenticated()) {
    logger.debug(`Calling centrales with ${req.body.id}:${req.body.cid}`);
    logger.debug(`Online centrales ${JSON.stringify(current_centrals)}`);
    let id = req.body.id + req.body.cid;
    if (current_centrals.hasOwnProperty(id)) {
      let ip = current_centrals[id];
      ip = current_centrals[id].split("::ffff:")[1];
      let url = "/?key=9481D657AAC47B22FF0B1CEAA0BC4158&ip=" + ip +
        "&format=json";
      logger.debug(`sending data to get ${url}`);

      https
        .get(
          {
            host: "api.ip2location.io",
            port: 443,
            path: url,
            family: 4,
          },
          (resp) => {
            let data = "";

            resp.on("data", (chunk) => {
              data += chunk;
              logger.debug(`getting ${data}`);
            });

            resp.on("end", () => {
              const geo = JSON.parse(data);
              logger.debug(`Calculating geo for ${ip} central ${id} as ${geo}`);
              res.send(JSON.stringify({ ip: current_centrals[id], geo: geo }));
            });
          },
        )
        .on("error", (err) => {
          logger.debug("Error on Geo location: ", err.message);
          res.send(
            JSON.stringify({
              ip: process.env.PANEL_HOST_1,
              geo: { latitude: -33.2, longitude: 70.0 },
            }),
          );
        });
    } else {
      logger.debug(`Geo sending hardcode data, no avaiable for ${id}`);
      res.send(
        JSON.stringify({
          ip: process.env.PANEL_HOST_2,
          geo: { latitude: -33.2, longitude: 70.0 },
        }),
      );
    }
  }
});

app.all("*", (req, res) => {
  res.redirect("/login");
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  logger.debug(`App listening at ${port}`);
});

var clients = {};
// this will hold in memory centrals that are currently alive.
var current_centrals = {};
commands = [];
const { WebSocketServer } = require("ws");
const wss = new WebSocketServer({
  port: process.env.WSPORT || 8000,
  host: process.env.PANEL_HOST,
  path: "/ws",
});

wss.on("connection", function connection(ws) {
  ws.send("Carlos Incendio\n\r");
  ws.on("error", function(e) {
    logger.debug("WebSocket error on client: " + e.stack);
  });

  ws.on("message", function message(data) {
    obj = JSON.parse(data);
    logger.debug(
      `Collecting command: ${JSON.stringify(obj, null, 4)} to central`,
    );

    if (!obj.data.localeCompare("REGISTER")) {
      logger.debug(
        `Registering new client connected to terminal: ${obj.central}`,
      );
      obj.ws = ws;
      clients[obj.id + obj.cid] = obj;
    } else {
      commands.push(obj);
      const buffer = Buffer.from(obj.data, "utf8");
      logger.debug("websocket client sending to USR-TCP232: %s ", buffer);
      logger.debug(`data to USR-TCP232 ${hexdump(buffer)}`);
    }
  });
  ws.on("disconnect", () => {
    ws.disconnect();
  });
});

listen_USRTCP232(clients);

function listen_USRTCP232(clients) {
  const USR232_PORT = process.env.USR232_PORT || 9000;
  const server = new net.Server();
  const eventos = {
    rearm: [0x7e, 0x4e],
    ack: [0x7e, 0x4c],
    silenciar: [0x7e, 0x4d],
    reset: [0x7e, 0x4e],
    evacuacion: [0x7e, 0x51],
    f1: [0x7e, 0x41],
    f2: [0x7e, 0x42],
    f3: [0x7e, 0x43],
    f4: [0x7e, 0x44],
    f5: [0x7e, 0x45],
    f6: [0x7e, 0x46],
    f7: [0x7e, 0x47],
    mant: [0x7e, 0x44, 0x50],
    hist: [0x7e, 0x41, 0x35, 0xd],
    version: [0x7e, 0x53],
  };

  server.listen(USR232_PORT, function() {
    logger.debug(
      `Server listening for USR-TCP232 requests on port ::${USR232_PORT}`,
    );
  });

  server.on("error", (e) => {
    console.log(`error in listen_USRTCP232 ${e}`);
  });

  var hb_counter = 0;
  var garbage_counter = 0;
  let HBCOUNT = process.env.HBCOUNT || 100;
  let HEARTBEAT_CHAR = process.env.HEARTBEAT_CHAR || "bcontrol";
  connections = {};
  server.on("connection", function(socket) {
    logger.debug(
      `A new connection from USR - TCP232 has been established.${socket.remoteAddress} : ${socket.remotePort}`,
    );
    socket.address = socket.remoteAddress;

    socket.on("data", function(chunk) {
      /* Here we are checking for a hearttbeat package
       *  if it's not a heartbeat then we send it to the console.
       *  A heartbeat package has it first byte set to 'H'
       */
      if (Array.from(chunk.toString())[0] != HEARTBEAT_CHAR) {
        // Check if valid data
        // 0x07 seems something always sends this byte but is not an event.
        if (
          !isASCII(chunk.toString(), true) ||
          chunk.toString().charCodeAt(0) == 0x7 ||
          chunk.toString().charCodeAt(0) == "&"
        ) {
          if (garbage_counter > 100) {
            logger.debug(
              `Discarding Non Event Data: ${chunk.toString()} from ${socket.remoteAddress}:${socket.remotePort}`,
            );
            garbage_counter = 0;
          }
          garbage_counter++;
          return;
        } else {
          logger.debug(`Event Data coming from USR-TCP232 `);
          logger.debug(`${hexdump(chunk)}`);
        }
        /*Here comes an event from one of the centrals
         * Insert it to database.
         * */
        //logger.debug(`This is not a heartbeat, procesing...`);
        //TODO : associate the correct ws socket with the correct client
        // Here is a problem, central ips will change without notice,
        // so we cannot relay in the database, just in current hb.
        logger.debug(
          `Broadcasting to terminals connected to ${socket.remoteAddress}`,
        );
        for (const p in clients) {
          logger.debug(`${p}`);
          if (current_centrals[p] == socket.remoteAddress) {
            logger.debug(`Sending evento to ws connected at ${p}`);
            clients[p].ws.send(chunk.toString());
          }
        }

        let t = new Date();
        timestamp = t.getDate() +
          "/" +
          (t.getMonth() + 1).toString().padStart(2, "0") +
          "/" +
          t.getFullYear() +
          " " +
          t.getHours().toString().padStart(2, "0") +
          ":" +
          t.getMinutes().toString().padStart(2, "0") +
          ":" +
          t.getSeconds().toString().padStart(2, "0");
        ip_address = socket.address;
        description = chunk.toString();
        // Retrieve heartbeat
        //
        let client_id = "";
        let central_id = "";
        let hb = "";
        let alias = "";

        if (connections.hasOwnProperty(socket.address + socket.remotePort)) {
          //- 0 : Tipo Paquete, siempre sera H (heartbeat)
          //- 1-3 : Id de Client (Hex)
          //- 4-6 : Id the Central (Hex)
          //- 7-17: R (Reservados para el futuro)

          hb = connections[socket.address + socket.remotePort];
          client_id = hb.slice(1, 4);
          central_id = hb.slice(4, 7);
          alias = central_id + ":" + hb.slice(7, 18);
        }
        // Here an event is inserted, we are only inserting the ones
        // described in Status Banners table.
        var banners = [
          "TROUBL",
          "PROBLEMA",
          "TROUBL IN SYSTEM",
          "AVERIA",
          "ALARM",
        ];
        logger.debug(`Evento: ${description.toUpperCase()}`);
        if (banners.some((item) => description.toUpperCase().includes(item))) {
          const ev = new Event({
            timestamp,
            description,
            ip_address,
            client_id,
            central_id,
            alias,
          });
          // Send Alert message to owner of central
          User.find({ client_id: client_id })
            .then((user) => {
              logger.debug(`Sending notification to ${user}`);
              sms_data = { phone: user[0].phone[0], msg: description };
              for (u of user) {
                for (p of u.phone) {
                  logger.debug(
                    `Sending notification to ${u.username} phone ${p}`,
                  );
                  SendNotification(p, description);
                }
              }
            })
            .catch((err) => {
              logger.debug(
                `Error sending notification to user_id : ${client_id} ${err}`,
              );
            });
          ev.save().catch((err) => {
            if (err) {
              logger.debug(
                `Could not register event using hb ${hb} err=${err}`,
              );
            } else {
              logger.debug(
                `Could not register event using hb ${hb} err=${err}`,
              );
            }
          });
        }

        // writing events to file:
        //
        fs.writeFile(
          process.env.EVENT_LOGS + client_id + central_id + ".log",
          description,
          { flag: "a+" },
          (err) => {
            if (err) {
              throw err;
            }
            console.log("File is updated.");
          },
        );
      } else {
        /* Here is a heartbeat
         * Using the hearbeat we could save the central information
         * so we are able to match it later using client_id and ip address.
         * Here we will write data from clients.
         */

        let hb = chunk.toString();
        let ip_address = socket.address;
        let client_id = hb.slice(1, 4);
        let central_id = hb.slice(4, 7);
        let alias = central_id + ":" + hb.slice(7, 18);
        connections[socket.address + socket.remotePort] = hb;
        // Here we could be more specific, as this will broadcast to every terminal connected to socket address.
        // in case of several terminals coming from one ip, then we will need to add remotePort if we need
        // to restrict events to only the specific terminals.
        // This is actually desirable as is an event that the operator
        // will catch in the terminal window, so real time events will
        // be seen in the operator window, so that's wanted for the
        //operator perspective. But in the future if wanted to make sure every
        //terminal operator just receives what's connected to then we
        //  need to add the base port to this key, so it will be: central id +
        // client id + base port

        current_centrals[client_id + central_id] = socket.address;
        let createdAt = new Date();

        const central = new Central({
          createdAt,
          ip_address,
          client_id,
          central_id,
          alias,
        });
        central.save().catch((err) => {
          if (err) {
            if (err.code !== 11000) {
              // TODO: This should be an upsert
              // we'll always dupe, need to remove non active terminals
              logger.debug(
                `Could not register central using hb ${hb} client=${client_id} central=${central_id} err=${err}`,
              );
            }
          } else {
            logger.debug(
              `Could not register central using hb ${hb} client=${client_id} central=${central_id} err=${err}`,
            );
          }
        });

        if (hb_counter >= HBCOUNT) {
          logger.debug(
            `Got Heartbeat from ${socket.remoteAddress} + ":" + ${socket.remotePort}`,
          );
          logger.debug(
            `Received ${hb_counter} heartbeat data from USR-TCP232 ${hexdump(
              chunk,
            )
            }`,
          );
          hb_counter = 0;
        }
        hb_counter++;

        // Here check the heartbeat for the client_id + central_id and write to it.
        commands.forEach((c) => {
          logger.debug(
            `iterating commands: ${JSON.stringify(c)
            }  need to match ${c.id}${c.cid}  this socket is for ${client_id}${central_id}`,
          );
          if (c.id + c.cid == client_id + central_id) {
            logger.debug(
              `Socket matched!!! sending command to appropiate central  ${c.id}${c.cid} this socket is ${socket.remoteAddress}:${socket.remotePort} with hb |${chunk.toString()}|`,
            );

            cmd = c.data;
            var bytesToSend;
            if (!eventos.hasOwnProperty(cmd)) {
              bytes = toUTF8Array(cmd);
              bytes.push(0x0d);
              bytesToSend = bytes;
            } else {
              bytesToSend = eventos[cmd];
            }
            logger.debug(`about to send command |${cmd.trim()}|`);
            bytes = Buffer.from(bytesToSend);
            logger.debug(hexdump(bytes));
            socket.write(bytes);
            const index = commands.indexOf(c);
            if (index > -1) {
              logger.debug(
                `removing ${c.central} ${c.id} ${c.cid} cmd: ${bytes}`,
              );
              commands.splice(index, 1);
            }
          }
        });
      }
    });

    socket.on("end", function() {
      logger.debug("Closing connection with USR-TCP232 client");
    });

    socket.on("error", function(err) {
      logger.debug(` ERROR On USR - TCP232 ${err}`);
    });
  });
}

var _fillUp = function(value, count, fillWith) {
  var l = count - value.length;
  var ret = "";
  while (--l > -1) {
    ret += fillWith;
  }
  return ret + value;
},
  hexdump = function(buffer, offset, length) {
    offset = offset || 0;
    length = length || buffer.length;

    var out = _fillUp("Offset", 8, " ") +
      "  00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F\n";
    var row = "";
    for (var i = 0; i < length; i += 16) {
      row += _fillUp(offset.toString(16).toUpperCase(), 8, "0") + "  ";
      var n = Math.min(16, length - offset);
      var string = "";
      for (var j = 0; j < 16; ++j) {
        if (j < n) {
          var value = buffer.readUInt8(offset);
          string += value >= 32 ? String.fromCharCode(value) : ".";
          row += _fillUp(value.toString(16).toUpperCase(), 2, "0") + " ";
          offset++;
        } else {
          row += "   ";
          string += " ";
        }
      }
      row += " " + string + "\n";
    }
    out += row;
    return out;
  };

function toUTF8Array(str) {
  var utf8 = [];
  for (var i = 0; i < str.length; i++) {
    var charcode = str.charCodeAt(i);
    if (charcode < 0x80) utf8.push(charcode);
    else if (charcode < 0x800) {
      utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
    } else if (charcode < 0xd800 || charcode >= 0xe000) {
      utf8.push(
        0xe0 | (charcode >> 12),
        0x80 | ((charcode >> 6) & 0x3f),
        0x80 | (charcode & 0x3f),
      );
    } // surrogate pair
    else {
      i++;
      // UTF-16 encodes 0x10000-0x10FFFF by
      // subtracting 0x10000 and splitting the
      // 20 bits of 0x0-0xFFFFF into two halves
      charcode = 0x10000 +
        (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      utf8.push(
        0xf0 | (charcode >> 18),
        0x80 | ((charcode >> 12) & 0x3f),
        0x80 | ((charcode >> 6) & 0x3f),
        0x80 | (charcode & 0x3f),
      );
    }
  }
  return utf8;
}

function isASCII(str, extended) {
  return (extended ? /^[\x00-\xFF]*$/ : /^[\x00-\x7F]*$/).test(str);
}

function isExpired(date1, date2, remaining_days) {
  logger.debug(`Date1 ${date1} Date2 ${date2}`);
  if (
    date1 === undefined ||
    date2 === undefined ||
    remaining_days === undefined
  ) {
    return false;
  }

  var diff = date2.getTime() - date1.getTime();
  var days = diff / (1000 * 3600 * 24);
  logger.debug(`days passed from acquired: ${days}`);
  if (remaining_days >= days) return false;
  else return true;
}

/*Message templates are the only type of message that can be sent to cus
tomers who have yet to message you, or have not messaged you in the last
 24 hours. Thus, message templates are primarily used to initiate conver
sations with customers.
So we need just  send a Template so the user could check in there.
*/

async function SendNotification(phone, msg) {
  var request = require("request");
  request(
    {
      headers: {
        "Authorization": "Bearer " + process.env.CLOUD_API_ACCESS_TOKEN,
      },
      url: process.env.CLOUD_API_URL,
      method: "POST",
      json: true,
      body: {
        "messaging_product": "whatsapp",
        "to": phone,
        "type": "template",
        "template": {
          "name": process.env.WA_TEMPLATE,
          "language": { "code": "es" },
          "components": [{
            "type": "body",
            "parameters": [{
              "type": "text",
              "text": msg.replace(/(\r\n|\n|\r|(  ))/gm, ""),
            }],
          }],
        },
      },
    },
    function(error, response, _) {
      if (error) {
        logger.debug(
          `Error sending Whatsapp for ${phone} error is : ${error}`,
        );
      } else {
        logger.debug(
          `Whatsapp for phone ${phone} sent response is: ${JSON.stringify(response.body)
          }`,
        );
      }
    },
  );
}

function SendSMS(data) {
  token_request = {
    institucion: "xxxx", // --> used by sentranland.
    tipo_servicio: "3",
    usuario: process.env.SMS_ACCOUNT,
    password: process.env.SMS_PASSWORD,
  };
  request(
    {
      url: process.env.SMS_TOKEN_URL,
      method: "POST",
      json: true,
      body: token_request,
    },
    function(error, response, body) {
      if (error) {
        logger.debug(`Failed getting token ${token_request} ERR is : ${error}`);
      } else {
        logger.debug(`getting token ${data} Response is : ${response}`);
        token = response.descripcion;
        var sms_request = {
          institucion: "xxx",
          tipo_servicio: "3",
          usuario: "xxxxx",
          password: process.env.SMS_PASSWORD,
          token: response.descripcion,
          mensaje: data.msg,
          fono: data.phone,
        };

        request(
          {
            url: process.env.SMS_TOKEN_URL,
            method: "POST",
            json: true,
            body: sms_request,
          },
          function(error, response, body) {
            if (error) {
              logger.debug(
                `Error sending SMS ${sms_request} error is : ${error}`,
              );
            } else {
              logger.debug(`SMS sent response is: ${response}`);
            }
          },
        );
      }
    },
  );
}
