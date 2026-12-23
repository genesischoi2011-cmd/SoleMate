// Create the interactive map
const map = L.map("map").setView(
    [41.4993, -81.6944],
    13
);

// Add the map background
L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    {
        maxZoom: 19,
        attribution: "Tiles &copy; Esri"
    }
).addTo(map);
function exportDrafts() {
    const drafts = JSON.parse(
        localStorage.getItem("solemate-drafts") || "{}"
    );

    const file = new Blob(
        [JSON.stringify(drafts, null, 2)],
        { type: "application/json" }
    );

    const url = URL.createObjectURL(file);

    const link = document.createElement("a");
    link.href = url;
    link.download = "solemate-drafts.json";
    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const exportControl = L.control({
    position: "bottomleft"
});

exportControl.onAdd = function () {
    const button = document.createElement("button");

    button.textContent = "Export observations";

    button.addEventListener("click", exportDrafts);

    L.DomEvent.disableClickPropagation(button);

    return button;
};

exportControl.addTo(map);
function getPathLength(feature) {
    if (feature.geometry.type !== "LineString") {
        return null;
    }

    const coordinates = feature.geometry.coordinates;
    let total = 0;

    for (let i = 1; i < coordinates.length; i++) {

        const [lon1, lat1] = coordinates[i - 1];
        const [lon2, lat2] = coordinates[i];

        total += map.distance(
            [lat1, lon1],
            [lat2, lon2]
        );
    }

    return total;
}
function getComponentSizes(graph) {
    const visited = new Set();
    const sizes = [];

    for (const start of graph.keys()) {

        if (visited.has(start)) continue;

        const stack = [start];
        visited.add(start);

        let count = 0;

        while (stack.length > 0) {
            const node = stack.pop();
            count++;

            for (const edge of graph.get(node)) {

                if (!visited.has(edge.to)) {
                    visited.add(edge.to);
                    stack.push(edge.to);
                }
            }
        }

        sizes.push(count);
    }

    return sizes.sort((a, b) => b - a);
}
function findNearestNode(graph, point) {
    let nearest = null;
    let minimum = Infinity;

    for (const node of graph.keys()) {

        const [lon, lat] = node.split(",").map(Number);

        const distance = map.distance(point, [lat, lon]);

        if (distance < minimum) {
            minimum = distance;
            nearest = node;
        }
    }

    return minimum <= 30 ? nearest : null;
}
function setupRouteTest(graph) {

    let selecting = false;
    let start = null;

    const routeLayers = L.layerGroup().addTo(map);

    const control = L.control({ position: "bottomleft" });

    const button = document.createElement("button");
    button.textContent = "Test route";

    const status = document.createElement("div");
    status.textContent = "Experimental routing";

    control.onAdd = function () {
        const panel = document.createElement("div");

        panel.style.background = "white";
        panel.style.padding = "8px";

        panel.appendChild(button);
        panel.appendChild(status);

        L.DomEvent.disableClickPropagation(panel);

        return panel;
    };

    control.addTo(map);

    button.addEventListener("click", () => {
        routeLayers.clearLayers();
        start = null;
        selecting = true;

        status.textContent = "Select a starting point";
    });

    map.on("click", event => {

        if (!selecting) return;

        map.closePopup();

        const node = findNearestNode(graph, event.latlng);

        if (node === null) {
            status.textContent = "Click closer to a mapped path";
            return;
        }

        if (start === null) {

            start = node;

            const [lon, lat] = node.split(",").map(Number);

            L.circleMarker([lat, lon]).addTo(routeLayers);

            status.textContent = "Select a destination";
            return;
        }

        const result = dijkstra(graph, start, node);

        selecting = false;

        if (!result) {
            status.textContent = "No mapped connection found";
            return;
        }

        const coordinates = result.path.map(point => {
            const [lon, lat] = point.split(",").map(Number);
            return [lat, lon];
        });

        L.polyline(coordinates, {
            color: "#0e7490",
            weight: 6,
            dashArray: "8 5",
            interactive: false
        }).addTo(routeLayers);

        status.textContent =
            "Test route: " + result.distance.toFixed(0) + " m";
    });
}
function dijkstra(
    graph,
    start,
    end,
    edgeCost = edge => edge.distance
) {

    if (!graph.has(start) || !graph.has(end)) {
        return null;
    }

    const distances = new Map([[start, 0]]);
    const physicalDistances = new Map([[start, 0]]);
    const previous = new Map();
    const unvisited = new Set(graph.keys());

    while (unvisited.size > 0) {

        let current = null;
        let best = Infinity;

        for (const node of unvisited) {
            const distance = distances.get(node) ?? Infinity;

            if (distance < best) {
                best = distance;
                current = node;
            }
        }

        if (current === null) return null;
        if (current === end) break;

        unvisited.delete(current);

        for (const edge of graph.get(current)) {

            if (!unvisited.has(edge.to)) continue;

            const cost = edgeCost(edge);

            if (!Number.isFinite(cost) || cost < 0) continue;

            const newDistance = best + cost;

            if (newDistance < (distances.get(edge.to) ?? Infinity)) {
                distances.set(edge.to, newDistance);
                physicalDistances.set(
                    edge.to,
                    physicalDistances.get(current) + edge.distance
                );
                previous.set(edge.to, current);
            }
        }
    }

    const path = [];
    let node = end;

    while (node !== undefined) {
        path.unshift(node);
        node = previous.get(node);
    }

    return {
        path: path,
        distance: physicalDistances.get(end),
        cost: distances.get(end)
    };
}
const comparisonGraph = new Map([

    ["A", [
        { to: "B", distance: 50, penalty: 0.1 },
        { to: "C", distance: 80, penalty: 0.9 }
    ]],

    ["B", [
        { to: "A", distance: 50, penalty: 0.1 },
        { to: "C", distance: 50, penalty: 0.1 }
    ]],

    ["C", [
        { to: "A", distance: 80, penalty: 0.9 },
        { to: "B", distance: 50, penalty: 0.1 }
    ]]
]);

console.log(
    "Shortest route:",
    dijkstra(comparisonGraph, "A", "C")
);

console.log(
    "Condition-aware route:",
    dijkstra(
        comparisonGraph,
        "A",
        "C",
        edge => edge.distance * (1 + edge.penalty)
    )
);
const testGraph = new Map([
    ["A", [
        { to: "B", distance: 4 },
        { to: "C", distance: 10 }
    ]],

    ["B", [
        { to: "A", distance: 4 },
        { to: "C", distance: 3 }
    ]],

    ["C", [
        { to: "A", distance: 10 },
        { to: "B", distance: 3 }
    ]],

    ["D", []]
]);

console.log("Route test:", dijkstra(testGraph, "A", "C"));

console.log("Disconnected test:", dijkstra(testGraph, "A", "D"));
function buildGraph(features) {
    const graph = new Map();

    for (const feature of features) {

        if (feature.geometry.type !== "LineString") {
            continue;
        }

        const coordinates = feature.geometry.coordinates;

        for (let i = 1; i < coordinates.length; i++) {

            const [lon1, lat1] = coordinates[i - 1];
            const [lon2, lat2] = coordinates[i];

            const a = `${lon1},${lat1}`;
            const b = `${lon2},${lat2}`;

            if (a === b) continue;

            const distance = map.distance(
                [lat1, lon1],
                [lat2, lon2]
            );

            if (!graph.has(a)) graph.set(a, []);
            if (!graph.has(b)) graph.set(b, []);

            graph.get(a).push({ to: b, distance });
            graph.get(b).push({ to: a, distance });
        }
    }

    return graph;
}
function calculateScore(P, A, L, C, K) {
    const scores = [P, A, L, C, K];

    if (!scores.every(score =>
        Number.isFinite(score) && score >= 0 && score <= 10
    )) {
        return null;
    }

    return 0.30 * P
        + 0.25 * A
        + 0.20 * L
        + 0.15 * C
        + 0.10 * K;
}
function createObservationForm(feature, observations) {

    const id = feature.properties["@id"];
    const previous = observations[id] || {};
    const isCrossing = feature.properties.footway === "crossing";

    const yesNo = ["Yes", "No"];

    const commonFields = [
        ["observation_date", "Observation date", "date"],
        ["inspection_complete", "Entire segment inspected?", yesNo]
    ];

    const sidewalkFields = [
        ["surface_material", "Surface material",
            ["Concrete", "Asphalt", "Brick", "Gravel", "Other"]],

        ["defect_count", "Damaged areas (whole segment)", "integer"],

        ["damage_type", "Types of pavement damage", "text"],

        ["clear_width_m", "Minimum measured clear width (m)", "decimal"],

        ["obstructions", "Obstructions present?", yesNo],

        ["lighting_fixtures", "Lighting fixtures present?", yesNo],

        ["sidewalk_gaps", "Sidewalk gaps present?", yesNo],

        ["construction_observed", "Construction or closure?", yesNo],

        ["separation", "Separation from vehicles",
            ["Grass or buffer", "Physical barrier", "Curb only",
                "None", "Not adjacent to road"]]
    ];

    const crossingFields = [
        ["crossing_markings", "Crossing markings",
            ["Marked", "Unmarked"]],

        ["traffic_control", "Traffic control",
            ["Traffic signal", "Stop sign", "Yield sign",
                "None observed", "Other"]],

        ["curb_ramps", "Curb ramps",
            ["Both ends", "One end", "Neither", "Not applicable"]],

        ["refuge_island", "Refuge island present?", yesNo],

        ["lighting_fixtures", "Lighting fixtures present?", yesNo],

        ["obstructions", "Obstructions present?", yesNo]
    ];

    const fields = [
        ...commonFields,
        ...(isCrossing ? crossingFields : sidewalkFields),
        ["notes", "Infrastructure notes", "text"]
    ];

    const form = document.createElement("form");
    form.style.maxHeight = "320px";
    form.style.overflowY = "auto";
    form.style.display = "grid";
    form.style.gap = "8px";

    const inputs = {};

    for (const [key, name, type] of fields) {

        const label = document.createElement("label");
        label.textContent = name;

        let input;

        if (Array.isArray(type)) {

            input = document.createElement("select");

            for (const value of ["", ...type]) {

                const option = document.createElement("option");

                option.value = value;
                option.textContent = value || "Unknown";

                input.appendChild(option);
            }

        } else {

            input = document.createElement("input");

            if (type === "integer" || type === "decimal") {
                input.type = "number";
                input.min = "0";
                input.step = type === "integer" ? "1" : "0.01";
            } else {
                input.type = type;
            }
        }

        input.value = previous[key] ?? "";
        input.style.width = "100%";

        label.appendChild(input);
        form.appendChild(label);

        inputs[key] = input;
    }

    const save = document.createElement("button");
    save.textContent = "Save observation";

    const status = document.createElement("div");

    form.appendChild(save);
    form.appendChild(status);

    form.addEventListener("submit", event => {

        event.preventDefault();

        const record = {};

        for (const [key, input] of Object.entries(inputs)) {

            const value = input.value.trim();

            record[key] = value === ""
                ? null
                : input.type === "number"
                    ? Number(value)
                    : value;
        }

        if (!isCrossing) {

            const length = getPathLength(feature);

            if (record.inspection_complete !== "Yes") {
                record.defect_count = null;
            }

            record.defects_per_100m =
                record.defect_count !== null &&
                    length !== null && length > 0
                    ? record.defect_count / length * 100
                    : null;
        }

        record.saved_at = new Date().toISOString();

        try {

            const drafts = JSON.parse(
                localStorage.getItem("solemate-drafts") || "{}"
            );

            drafts[id] = {
                ...drafts[id],
                ...record
            };

            localStorage.setItem(
                "solemate-drafts",
                JSON.stringify(drafts)
            );

            observations[id] = {
                ...observations[id],
                ...record
            };

            status.textContent = "Observation saved locally.";

        } catch (error) {

            status.textContent = "Unable to save observation.";
            console.error(error);
        }
    });

    return form;
}
function getPathScore(feature, observations) {
    const id = feature.properties["@id"];
    const p = observations[id];

    if (!p) {
        return null;
    }

    return calculateScore(
        p.pavement,
        p.accessibility,
        p.lighting,
        p.continuity,
        p.construction
    );
}

console.log(calculateScore(8, 9, 4, 10, 7));
const pilotBounds = L.latLngBounds(
    [41.36847639194054, -81.45585544846601],
    [41.389890444824076, -81.42474182389324]
);
// Load sidewalk data
Promise.all([
    fetch("./sidewalks.geojson").then(response => response.json()),
    fetch("./observations.json").then(response => response.json())
])
    .then(([data, observations]) => {

        const savedDrafts = JSON.parse(
            localStorage.getItem("solemate-drafts") || "{}"
        );

        for (const id of Object.keys(savedDrafts)) {
            observations[id] = {
                ...observations[id],
                ...savedDrafts[id]
            };
        }

        const tags = [
            "surface",
            "smoothness",
            "lit",
            "wheelchair",
            "width",
            "incline",
            "crossing",
            "construction"
        ];

        const total = data.features.length;

        const coverage = tags.map(tag => {
            const count = data.features.filter(feature =>
                feature.properties?.[tag] != null
            ).length;

            return {
                tag: tag,
                count: count,
                percentage: (count / total * 100).toFixed(2)
            };
        });

        console.table(coverage);
        const pathTypes = {};

        for (const feature of data.features) {
            const type = feature.properties?.footway || "unspecified";

            pathTypes[type] = (pathTypes[type] || 0) + 1;
        }

        console.table(pathTypes);
        const pilotFeatures = data.features.filter(feature => {
            const bounds = L.geoJSON(feature).getBounds();

            return pilotBounds.intersects(bounds);
        });

        const pilotData = {
            type: "FeatureCollection",
            features: pilotFeatures
        };

        console.log("Pilot area features:", pilotFeatures.length);
        const graph = buildGraph(pilotFeatures);
        const components = getComponentSizes(graph);

        console.log("Connected groups:", components.length);
        console.log("Largest connected group:", components[0]);
        console.log("Graph nodes:", graph.size);

        console.log("Example node:", graph.entries().next().value);
        const sidewalkLayer = L.geoJSON(pilotData, {
            style: feature => {
                const type = feature.properties?.footway;

                if (type === "crossing") {
                    return {
                        color: "#e59a34",
                        weight: 4
                    };
                }

                if (type === "sidewalk") {
                    return {
                        color: "#6366f1",
                        weight: 3
                    };
                }

                return {
                    color: "#9ca3af",
                    weight: 2
                };
            },
            onEachFeature: (feature, layer) => {
                const properties = feature.properties;
                const score = getPathScore(feature, observations);

                const popup = document.createElement("div");

                popup.textContent =
                    properties["@id"] + " | Score: " +
                    (score === null ? "Unassessed" : score.toFixed(2) + "/10");

                const length = getPathLength(feature);

                if (length !== null) {
                    popup.textContent +=
                        " | Length: " + length.toFixed(1) + " m";
                }
                if (["sidewalk", "crossing"].includes(properties.footway)) {
                    const button = document.createElement("button");

                    button.textContent = "Start observation";

                    button.addEventListener("click", () => {
                        const form = createObservationForm(feature, observations);
                        button.replaceWith(form);
                    });

                    popup.appendChild(document.createElement("br"));
                    popup.appendChild(button);
                }
                layer.bindPopup(popup);
            },
            attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'
        }).addTo(map);

        map.fitBounds(pilotBounds);
        setupRouteTest(graph);

    })
    .catch(error => console.error(error));