const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

let reports = [];

app.post("/report", (req, res) => {
  const { lat, lng, bearing } = req.body;

  if (lat == null || lng == null || bearing == null) {
    return res.status(400).json({
      ok: false,
      error: "Missing lat, lng, or bearing"
    });
  }

  const report = {
    lat: Number(lat),
    lng: Number(lng),
    bearing: Number(bearing),
    time: new Date().toISOString()
  };

  reports.push(report);

  console.log("Fire report received:", report);

  res.json({
    ok: true,
    report
  });
});

app.get("/reports", (req, res) => {
  res.json(reports);
});

app.post("/clear", (req, res) => {
  reports = [];
  res.json({
    ok: true
  });
});

app.get("/", (req, res) => {
  res.send(`
<!DOCTYPE html>
<html>
<head>
  <title>Fire MVP Map</title>

  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
  />

  <style>
    body {
      margin: 0;
      font-family: Arial, sans-serif;
    }

    #map {
      height: 100vh;
      width: 100vw;
    }

    #panel {
      position: absolute;
      top: 10px;
      left: 10px;
      z-index: 1000;
      background: white;
      padding: 12px;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.25);
    }

    button {
      padding: 8px 12px;
      margin-top: 8px;
      cursor: pointer;
    }
  </style>
</head>

<body>

<div id="panel">
  <strong>Fire MVP Backend Map</strong>
  <div id="count">Reports: 0</div>

  <button onclick="clearReports()">
    Clear Reports
  </button>
</div>

<div id="map"></div>

<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

<script>

const map = L.map("map").setView([15.48, 120.59], 13);

L.tileLayer(
  "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  {
    maxZoom: 19,
    attribution: "© OpenStreetMap"
  }
).addTo(map);

let layers = [];

function destinationPoint(lat, lng, bearing, distanceMeters) {

  const R = 6371000;

  const brng = bearing * Math.PI / 180;

  const lat1 = lat * Math.PI / 180;
  const lng1 = lng * Math.PI / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(distanceMeters / R) +
    Math.cos(lat1) * Math.sin(distanceMeters / R) * Math.cos(brng)
  );

  const lng2 = lng1 + Math.atan2(
    Math.sin(brng) * Math.sin(distanceMeters / R) * Math.cos(lat1),
    Math.cos(distanceMeters / R) - Math.sin(lat1) * Math.sin(lat2)
  );

  return [
    lat2 * 180 / Math.PI,
    lng2 * 180 / Math.PI
  ];
}

async function loadReports() {

  const response = await fetch("/reports");

  const reports = await response.json();

  document.getElementById("count").innerText =
    "Reports: " + reports.length;

  layers.forEach(layer => map.removeLayer(layer));

  layers = [];

  if (reports.length === 0) {
    return;
  }

  const bounds = [];

  reports.forEach((report, index) => {

    const start = [report.lat, report.lng];

    const end = destinationPoint(
      report.lat,
      report.lng,
      report.bearing,
      5000
    );

    bounds.push(start);
    bounds.push(end);

    const marker = L.marker(start).addTo(map);

    marker.bindPopup(
      "<strong>Report " + (index + 1) + "</strong><br>" +
      "Lat: " + report.lat + "<br>" +
      "Lng: " + report.lng + "<br>" +
      "Bearing: " + report.bearing + "°"
    );

    const line = L.polyline(
      [start, end],
      {
        color: "red",
        weight: 3
      }
    ).addTo(map);

    layers.push(marker);
    layers.push(line);
  });

  map.fitBounds(bounds, {
    padding: [40, 40]
  });
}

async function clearReports() {

  await fetch("/clear", {
    method: "POST"
  });

  loadReports();
}

loadReports();

setInterval(loadReports, 3000);

</script>

</body>
</html>
  `);
});

app.listen(PORT, () => {
  console.log("Server running on port " + PORT);
});
