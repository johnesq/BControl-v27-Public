//const { FitAddon } = require("xterm-addon-fit");

function customAlert(msg, duration) {
  var styler = document.createElement("div");
  styler.setAttribute("id", "custom-alert");
  styler.innerHTML = "<h1><p align='center'>" + msg + "</p></h1>";
  setTimeout(function () {
    styler.parentNode.removeChild(styler);
  }, duration);
  document.body.appendChild(styler);
}

var term = new Terminal({
  cursorBlink: true,
  rows: 5,
  cols: 70,
  fontSize: 14,
  enableBold: true,
  screenKeys: true,
  theme: {
    background: "green",
    foreground: "black",
  },
  convertEOL: true,
});

var fitAddon = new FitAddon.FitAddon();

term.loadAddon(fitAddon);

term.write("\tBCONTROL TERMINAL\n\r");
term.write("\tby CKDevelopment Security LLC");
term.open(document.getElementById("terminal"));

function onSize() {
  fitAddon.fit(); // note: fitAddon.proposeDimensions() only will produce the correct result
  const dimensions = fitAddon.proposeDimensions();
  if (dimensions?.cols && dimensions?.rows) {
    term.resize(dimensions.cols, dimensions.rows);
    term.resize(dimensions.cols, 5);
  }
}

window.addEventListener("resize", onSize, false);

term.focus();
var socket;
var beep1 = new Audio("resources/beep.wav");
var beep2 = new Audio("resources/beep2.wav");
var beep3 = new Audio("resources/beep3.wav");

var keys = [];

term.onKey((e) => {
  if (socket) {
    keys.push(e.key);
    if (keys.length == 1 && (e.key == "\r" || e.key.charCodeAt(0) == 0x1b)) {
      beep2.play();
      //customAlert(`enviando Enter ${e.key.charCodeAt(0)}`, "1000");
      term.write(e.key.charCodeAt(0));
      obj = {};
      obj.central = $("#central").val().split("|")[2];
      obj.id = $("#central").val().split("|")[1];
      obj.cid = $("#central").val().split("|")[0];
      obj.data = keys[0];
      socket.send(JSON.stringify(obj));
      keys = [];
    } else if (e.key == "\r") {
      beep2.play();
      //customAlert(`enviando ${keys.join("")}`, "1000");
      term.write(keys.join("") + "\r\n");
      obj = {};
      obj.central = $("#central").val().split("|")[2];
      obj.id = $("#central").val().split("|")[1];
      obj.cid = $("#central").val().split("|")[0];
      obj.data = keys.join("");
      socket.send(JSON.stringify(obj));
      keys = [];
    }
  }
});

const f1 = document.getElementById("f1");
const f2 = document.getElementById("f2");
const ack = document.getElementById("confirmar");
const eva = document.getElementById("evac");
const sil = document.getElementById("silenciar");
const res = document.getElementById("rearm");
const mant = document.getElementById("mant");
const hist = document.getElementById("hist");
const con = document.getElementById("connect");
const clean = document.getElementById("clean");
const disconnect = document.getElementById("disc");
const version = document.getElementById("version");

var socket;
function reconnect() {
  socket = new WebSocket("wss://bcontrolterminal.cl/ws");
  // Registering terminal
  term.write("\x1b[H\x1b[2J");

  socket.onmessage = function (event) {
    beep3.play();
    term.write(event.data);
  };

  socket.onclose = function (event) {
    if (event.wasClean) {
    } else {
      console.log(`[close] Connection died code ${event.code}`);
      term.write("Connection closed, please click CONN to reconnect ");
    }
  };

  socket.onerror = function (error) {
    console.log(`${error} `);
  };
  console.log("before registering");
}

function register() {
  obj = {};
  obj.data = "REGISTER";
  obj.central = $("#central").val().split("|")[2];
  obj.id = $("#central").val().split("|")[1];
  obj.cid = $("#central").val().split("|")[0];
  socket.send(JSON.stringify(obj));
}

function senddata(data) {
  beep2.play();
  obj = {};
  obj.data = data;
  obj.central = $("#central").val().split("|")[2];
  obj.id = $("#central").val().split("|")[1];
  obj.cid = $("#central").val().split("|")[0];
  socket.send(JSON.stringify(obj));
  register();
}

clean.addEventListener("click", () => {
  term.write("\x1b[H\x1b[2J");
});

version.addEventListener("click", () => {
  register();
  senddata("version");
});

disconnect.addEventListener("click", () => {
  term.write("\x1b[H\x1b[2J");
  term.write(
    "DISCONNECTING FROM CENTRAL: " + $("#central").val().split("|")[0] + "\r\n",
  );
  if (socket) {
    socket.close();
  } else {
    term.write(
      "CENTRAL: " +
        $("#central").val().split("|")[0] +
        " IS ALREADY DISCONNECTED\r\n",
    );
  }
});

con.addEventListener("click", () => {
  reconnect();
});

f1.addEventListener("click", () => {
  register();
  senddata("f1");
});

f2.addEventListener("click", () => {
  senddata("f2");
});

ack.addEventListener("click", () => {
  senddata("ack");
});

eva.addEventListener("click", () => {
  senddata("evacuacion");
});

sil.addEventListener("click", () => {
  senddata("silenciar");
});

res.addEventListener("click", () => {
  senddata("rearm");
});

mant.addEventListener("click", () => {
  senddata("mant");
});

hist.addEventListener("click", () => {
  senddata("hist");
});

/* This will load events table for each client.
 *  @creds is client_id and credentials.
 */

async function GetEvents(creds) {
  //fetch("http://example.invalid:3000/events", {
  fetch("https://bcontrolterminal.cl/events", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ client_id: creds, limit: 6 }),
  })
    .then((res) => res.json())
    .then((data) => {
      let td = "";
      let contacto = $("#central").val().split("|")[3];
      data.forEach(function (events) {
        if (events.description.includes("alarm")) {
          td += `<tr>
    <td class="table-danger"> ${events.central_id}  </td>
    <td class="table-danger"> ${events.alias}  </td>
    <td class="table-danger"> ${events.timestamp}   </td>
    <td class="table-danger"> ${events.description} </td>
    </tr> `;
        } else {
          td += `<tr>
    <td class="table-light"> ${events.central_id}  </td>
    <td class="table-light"> ${events.alias}  </td>
    <td class="table-light"> ${events.timestamp}   </td>
    <td class="table-light"> ${events.description} </td>
    </tr> `;
        }
      });
      document.getElementById("tbody").innerHTML = td;
    })
    .catch((error) => {
      console.log(error);
    });
  setTimeout(GetEvents, 5 * 1000, $("#central").val().split("|")[1]);
}
GetEvents($("#central").val().split("|")[1]);

var intervalId = window.setInterval(function () {
  term.focus();
}, 5500);
