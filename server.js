const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

let reports = [];

function toXY(lat, lng, originLat) {
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLng = 111320 * Math.cos(originLat * Math.PI / 180);

  return {
    x: lng * metersPerDegreeLng,
    y: lat * metersPerDegreeLat
  };
}

function toLatLng(x, y, originLat) {
  const metersPerDegreeLat = 111320;
  const metersPerDegreeLng = 111320 * Math.cos(originLat * Math.PI / 180);

  return {
    lat: y / metersPerDegreeLat,
    lng: x / metersPerDegreeLng
  };
}

function lineIntersection(r1, r2) {
  const originLat = (r1.lat + r2.lat) / 2;

  const p1 = toXY(r1.lat, r1.lng, originLat);
  const p2 = toXY(r2.lat, r2.lng, originLat);

  const b1 = r1.bearing * Math.PI / 180;
  const b2 = r2.bearing * Math.PI / 180;

  const d1 = {
    x: Math.sin(b1),
    y: Math.cos(b1)
  };

  const d2 = {
    x: Math.sin(b2),
    y: Math.cos(b2)
  };

  const denominator = d1.x * d2.y - d1.y * d2.x;

  if (Math.abs(denominator) < 0.000001) {
    return null;
  }

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;

  const t = (dx * d2.y - dy * d2.x) / denominator;

  if (t < 0) {
    return null;
  }

  const ix = p1.x + t * d1.x;
  const iy = p1.y + t * d1.y;

  return toLatLng(ix, iy, originLat);
}

function estimateFireLocation() {
  if (reports.length < 2) {
    return null;
  }

  const recent = reports.slice(-3);
  const intersections = [];

  for (let i = 0; i < recent.length; i++) {
    for (let j = i + 1; j < recent.length; j++) {
      const point = lineIntersection(recent[i], recent[j]);

      if (point) {
        intersections.push(point);
      }
    }
  }

  if (intersections.length === 0) {
    return null;
  }

  const avgLat =
    intersections.reduce((sum, p) => sum + p.lat, 0) / intersections.length;

  const avgLng =
    intersections.reduce((sum, p) => sum + p.lng, 0) / intersections.length;

  return {
    lat: avgLat,
    lng: avgLng,
    intersections
  };
}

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
    report,
    fireEstimate: estimateFireLocation()
  });
});

app.get("/reports", (req, res) => {
  res.json({
    reports,
    fireEstimate: estimateFireLocation()
  });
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
      max-width: 320px;
    }

    button {
      padding: 8px 12px;
      margin-top: 8px;
      cursor: pointer;
    }

    a {
      display: block;
      margin-top: 8px;
      color: blue;
      font-weight: bold;
    }
  </style>
</head>

<body>

<div id="panel">
  <strong>Fire MVP Backend Map</strong>
  <div id="count">Reports: 0</div>
  <div id="estimate">Fire pin: waiting for 2 reports</div>
  <div id="shareLink"></div>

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

const fireIcon = L.divIcon({
  html: "🔥",
  className: "",
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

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
  const data = await response.json();

  const reports = data.reports;
  const fireEstimate = data.fireEstimate;

  document.getElementById("count").innerText =
    "Reports: " + reports.length;

  layers.forEach(layer => map.removeLayer(layer));
  layers = [];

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
      "Bearing: " + report.bearing + "°<br>" +
      "Time: " + report.time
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

  if (fireEstimate) {
    const firePoint = [fireEstimate.lat, fireEstimate.lng];

    const fireMarker = L.marker(firePoint, {
      icon: fireIcon
    }).addTo(map);

    fireMarker.bindPopup(
      "<strong>Estimated Fire Location</strong><br>" +
      "Lat: " + fireEstimate.lat + "<br>" +
      "Lng: " + fireEstimate.lng
    );

    const fireCircle = L.circle(firePoint, {
      radius: 50,
      color: "orange",
      fillColor: "orange",
      fillOpacity: 0.25
    }).addTo(map);

    layers.push(fireMarker);
    layers.push(fireCircle);

    bounds.push(firePoint);

    document.getElementById("estimate").innerText =
      "Fire pin: " +
      fireEstimate.lat.toFixed(6) +
      ", " +
      fireEstimate.lng.toFixed(6);

    const googleMapsUrl =
      "https://www.google.com/maps?q=" +
      fireEstimate.lat +
      "," +
      fireEstimate.lng;

    document.getElementById("shareLink").innerHTML =
      '<a href="' + googleMapsUrl + '" target="_blank">Open fire pin in Google Maps</a>';
  } else {
    document.getElementById("estimate").innerText =
      "Fire pin: waiting for 2 good reports";

    document.getElementById("shareLink").innerHTML = "";
  }

  if (bounds.length > 0) {
    map.fitBounds(bounds, {
      padding: [40, 40]
    });
  }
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
