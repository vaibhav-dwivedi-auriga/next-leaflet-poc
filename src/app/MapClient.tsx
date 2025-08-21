'use client';

import './MapClient.css';
import React, { useEffect, useRef, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Polygon,
  Polyline,
  Popup,
  useMap,
  useMapEvent,
  LayersControl,
} from 'react-leaflet';
import L, { LatLngExpression, Icon, LeafletMouseEvent } from 'leaflet';

import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';

//default marker icons
delete (L.Icon.Default as any).prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: '/leaflet/marker-icon-2x.png',
  iconUrl: '/leaflet/marker-icon.png',
  shadowUrl: '/leaflet/marker-shadow.png',
});


// Animated moving marker
function AnimatedMarker({ path }: { path: LatLngExpression[] }) {
  const icon = createSpriteIcon('rocket', '#1e1f1e', 40);
  const [index, setIndex] = useState(0);
  const [trail, setTrail] = useState<LatLngExpression[]>([path[0]]);
  useEffect(() => {
    const id = setInterval(() => {
      setIndex((prev) => {
        const next = (prev + 1) % path.length;
        setTrail((t) => [...t, path[next]]);
        return next;
      });
    }, 500);
    return () => clearInterval(id);
  }, [path]);
  return (
    <>
      <Polyline positions={trail} color="red" />
      <Marker position={path[index]} icon={icon}>
        <Popup>Moving vehicle</Popup>
      </Marker>
    </>
  );
}

// Click-to-add marker
function ClickMarker({ onAdd }: { onAdd: (pos: LatLngExpression, details: string) => void }) {
  useMapEvent('click', async (e: LeafletMouseEvent) => {
    if (e.originalEvent.target instanceof HTMLElement &&
        e.originalEvent.target.closest('.leaflet-interactive')) {
      return;
    }

    const { lat, lng } = e.latlng;
    let details = `Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}`;

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
      );
      const json = await res.json();
      if (json.display_name) details += `\n${json.display_name}`;
    } catch {}

    onAdd([lat, lng], details);
  });
  return null;
}

function getDistance(a: L.LatLng, b: L.LatLng) {
  return a.distanceTo(b);
}

function interpolatePoint(a: L.LatLng, b: L.LatLng, ratio: number) {
  return L.latLng(
    a.lat + (b.lat - a.lat) * ratio,
    a.lng + (b.lng - a.lng) * ratio
  );
}

function getBearing(a: L.LatLng, b: L.LatLng) {
  const rad = Math.atan2(b.lng - a.lng, b.lat - a.lat);
  return (rad * 180) / Math.PI;
}

function DirectedPolyline({
  positions,
  color = 'blue',
  arrowSpacing = 200
}: {
  positions: LatLngExpression[];
  color?: string;
  arrowSpacing?: number;
}) {
  const map = useMap();

  useEffect(() => {
    const latlngs = positions.map((p) => L.latLng(p));
    const polyline = L.polyline(latlngs, { color, weight: 3 }).addTo(map);

    const arrowMarkers: L.Marker[] = []; // store our arrows

    let distanceSinceLastArrow = 0;
    for (let i = 0; i < latlngs.length - 1; i++) {
      const segmentStart = latlngs[i];
      const segmentEnd = latlngs[i + 1];
      const segmentLength = getDistance(segmentStart, segmentEnd);

      let pos = distanceSinceLastArrow;
      while (pos <= segmentLength) {
        const ratio = pos / segmentLength;
        const point = interpolatePoint(segmentStart, segmentEnd, ratio);
        const bearing = getBearing(segmentStart, segmentEnd);

        const arrowIcon = L.divIcon({
          className: '',
          html: `<div style="
            width: 0; height: 0;
            border-left: 5px solid transparent;
            border-right: 5px solid transparent;
            border-bottom: 10px solid ${color};
            transform: rotate(${bearing}deg);
          "></div>`,
          iconSize: [10, 10]
        });

        const arrowMarker = L.marker(point, { icon: arrowIcon, interactive: false }).addTo(map);
        arrowMarkers.push(arrowMarker);

        pos += arrowSpacing;
      }
      distanceSinceLastArrow = pos - segmentLength;
    }

    return () => {
      map.removeLayer(polyline);
      arrowMarkers.forEach(m => map.removeLayer(m)); // remove only our arrows
    };
  }, [map, positions, color, arrowSpacing]);

  return null;
}


// Cluster markers
function ClusterMarkers({
  markers,
  onRemoveMarker,
}: {
  markers: { position: LatLngExpression; details: string }[];
  onRemoveMarker: (index: number) => void;
}) {
  const map = useMap();
  const clusterRef = useRef<any>(null);
  const icon = createSpriteIcon('marker', '#ff4444');

  useEffect(() => {
    let mounted = true;
    import('leaflet.markercluster').then(() => {
      if (!mounted) return;
      if (clusterRef.current) {
        try {
          clusterRef.current.clearLayers();
          map.removeLayer(clusterRef.current);
        } catch {}
        clusterRef.current = null;
      }
      const group = (L as any).markerClusterGroup();
      markers.forEach((m, idx) => {
        const mk = L.marker(m.position as any, { icon });
        mk.bindPopup(m.details);
        mk.on('contextmenu', () => onRemoveMarker(idx));
        group.addLayer(mk);
      });
      clusterRef.current = group;
      map.addLayer(group);
    });
    return () => {
      mounted = false;
      if (clusterRef.current) {
        try {
          map.removeLayer(clusterRef.current);
        } catch {}
        clusterRef.current = null;
      }
    };
  }, [map, markers, onRemoveMarker]);
  return null;
}


// Search Box with Photon API
function SearchBox({ onAdd }: { onAdd: (pos: LatLngExpression, details: string) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const map = useMap();

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    try {
      const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=8`;
      const res = await fetch(photonUrl);
      const json = await res.json();

      if (json.features && json.features.length > 0) {
        const places = json.features.map((f: any) => ({
          lat: f.geometry.coordinates[1],
          lon: f.geometry.coordinates[0],
          display_name: f.properties.name
            ? `${f.properties.name}, ${f.properties.city || ''} ${f.properties.country || ''}`
            : f.properties.city || f.properties.country || 'Unnamed location'
        }));
        setResults(places);
      } else {
        setResults([]);
      }
    } catch (err) {
      console.error('Photon search error', err);
    }
  };

  const handleSelect = (place: any) => {
    const lat = parseFloat(place.lat);
    const lon = parseFloat(place.lon);
    const details = place.display_name;

    map.setView([lat, lon], 16);
    onAdd([lat, lon], details);
    setResults([]);
    setQuery(place.display_name);
  };

  return (
    <div className="search-box">
      <form onSubmit={handleSearch}>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search location..."
        />
        <button type="submit">🔍</button>
      </form>
      {results.length > 0 && (
        <ul className="search-results">
          {results.map((place, idx) => (
            <li key={idx} onClick={() => handleSelect(place)}>
              {place.display_name}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function KmlLayer({ url }: { url: string }) {
  const map = useMap();

  useEffect(() => {
    let layer: L.GeoJSON<any> | null = null;

    import('@mapbox/leaflet-omnivore').then((omnivore) => {
      const kmlLayer = (omnivore as any).kml(url) as L.GeoJSON<any>;
      kmlLayer.on('ready', () => {
        map.fitBounds(kmlLayer.getBounds());
      });
      kmlLayer.addTo(map);
      layer = kmlLayer;
    });

    return () => {
      if (layer) {
        map.removeLayer(layer);
      }
    };
  }, [map, url]);

  return null;
}


let drawnItemsLayer: L.FeatureGroup | null = null;
let drawControlInstance: L.Control.Draw | null = null;
let heatLayerInstance: L.Layer | null = null;

function MapPlugins() {
  const map = useMap();

  useEffect(() => {
    let mounted = true;

    // Drawing tools
    if (!drawnItemsLayer) {
      import('leaflet-draw').then(() => {
        if (!mounted || drawnItemsLayer) return;

        drawnItemsLayer = new L.FeatureGroup();
        map.addLayer(drawnItemsLayer);

        drawControlInstance = new L.Control.Draw({
          edit: { featureGroup: drawnItemsLayer },
          draw: { polygon: {}, polyline: {}, marker: {} },
        });
        map.addControl(drawControlInstance!);

        map.on(L.Draw.Event.CREATED, (e: any) => {
          drawnItemsLayer?.addLayer(e.layer);
        });
      });
    }

    // Heatmap
    if (!heatLayerInstance) {
      import('leaflet.heat').then(() => {
        if (!mounted || heatLayerInstance) return;

        const heatPoints: LatLngExpression[] = [
          // United Kingdom
          [51.5074, -0.1278],   // London
          [53.4808, -2.2426],   // Manchester
          [52.4862, -1.8904],   // Birmingham
          [55.9533, -3.1883],   // Edinburgh
          [55.8642, -4.2518],   // Glasgow
          [54.9783, -1.6174],   // Newcastle
          [50.7184, -3.5339],   // Exeter
          [51.4545, -2.5879],   // Bristol
          [57.1497, -2.0943],   // Aberdeen
          [53.4084, -2.9916],   // Liverpool
          [56.4907, -4.2026],   // Scottish Highlands

          // Ireland
          [53.3331, -6.2489],   // Dublin
          [51.8985, -8.4756],   // Cork
          [54.5970, -5.9300],   // Belfast

          // France
          [48.8566, 2.3522],    // Paris
          [50.6292, 3.0573],    // Lille
          [45.7640, 4.8357],    // Lyon
          [43.6047, 1.4442],    // Toulouse
          [43.2965, 5.3698],    // Marseille

          // Belgium
          [50.8503, 4.3517],    // Brussels
          [51.2194, 4.4025],    // Antwerp
          [51.0543, 3.7174],    // Ghent

          // Netherlands
          [52.3676, 4.9041],    // Amsterdam
          [51.9244, 4.4777],    // Rotterdam
          [52.0907, 5.1214],    // Utrecht
          [53.2194, 6.5665],    // Groningen

          [50.1109, 8.6821],    // Frankfurt
          [52.5200, 13.4050],   // Berlin
        ];


        // @ts-ignore
        heatLayerInstance = L.heatLayer(heatPoints, { 
          radius: 35,   // spread of each point
          blur: 15,     // softness of edges
          maxZoom: 10   // when zoomed in, keeps density
         }).addTo(map);

        // Fit bounds to the heatmap points
        const bounds = L.latLngBounds(heatPoints);
        map.fitBounds(bounds);
      });
    }

    return () => {
      mounted = false;
    };
  }, [map]);

  return null;
}


function createSpriteIcon(symbolId: string, color: string = '#3388ff', size: number = 32) {
  return L.divIcon({
    className: `custom-marker ${symbolId}-icon`,
    html: `
      <svg width="${size}" height="${size}" viewBox="0 0 32 32">
        <use href="/sprites_new.svg#${symbolId}" style="fill: ${color}"/>
      </svg>
    `,
    iconSize: [size, size],
    iconAnchor: [size/2, size/2],
    popupAnchor: [0, -size/2]
  });
}


// Main component
export default function MapClient() {
  const [clickMarkers, setClickMarkers] = useState<
    { position: LatLngExpression; details: string }[]
  >([]);
  const polygonCoords: LatLngExpression[][] = [
    [
      [51.515, -0.09],
      [51.52, -0.1],
      [51.52, -0.12],
    ],
  ];
  const animatedPath: LatLngExpression[] = [
    [51.5, -0.09],
    [51.505, -0.092],
    [51.51, -0.095],
    [51.515, -0.1],
  ];
  const [markerIcon, setMarkerIcon] = useState<L.Icon | L.DivIcon | null>(null);
  const [activeLayer, setActiveLayer] = useState('OpenStreetMap');

  const layerButtonsStyle: React.CSSProperties = {
    position: 'absolute',
    top: '20px',
    right: '20px',
    zIndex: 1000,
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  };

  const buttonStyle = {
    padding: '8px 16px',
    backgroundColor: 'white',
    border: '1px solid #ccc',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '14px',
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
  };

  // Layer URLs and attributions
  const layers = {
    OpenStreetMap: {
      url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OSM"
    },
    OpenTopoMap: {
      url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenTopoMap (CC-BY-SA)"
    },
    Satellite: {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      attribution: "&copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye"
    },
    TopoMap: {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
      attribution: "Tiles © Esri — Source: Esri, DeLorme, NAVTEQ, USGS, Intermap"
    }
  };

  useEffect(() => {
    const icon = createSpriteIcon('marker', '#ff4444');
    setMarkerIcon(icon);
  }, []);
  const handleAddMarker = (latlng: LatLngExpression, details: string) =>
    setClickMarkers((p) => [...p, { position: latlng, details }]);
  const handleRemoveMarker = (index: number) =>
    setClickMarkers((p) => p.filter((_, i) => i !== index));

  return (
    <>
      <div style={layerButtonsStyle}>
        {Object.keys(layers).map((layerName) => (
          <button
            key={layerName}
            style={{
              ...buttonStyle,
              backgroundColor: activeLayer === layerName ? '#007bff' : 'white',
              color: activeLayer === layerName ? 'white' : 'black',
            }}
            onClick={() => setActiveLayer(layerName)}
          >
            {layerName}
          </button>
        ))}
      </div>

      <MapContainer center={[51.505, -0.09]} zoom={13} style={{ height: '100vh', width: '100%' }}>
        <TileLayer 
          attribution={layers[activeLayer as keyof typeof layers].attribution}
          url={layers[activeLayer as keyof typeof layers].url}
        />
        <KmlLayer url="/data/mines.kml" />

        <Polygon positions={polygonCoords} color="green">
          <Popup>Polygon area</Popup>
        </Polygon>
        <DirectedPolyline positions={animatedPath} color="red" arrowSpacing={150} />
        <AnimatedMarker path={animatedPath} />
        <ClusterMarkers markers={clickMarkers} onRemoveMarker={handleRemoveMarker} />
        <ClickMarker onAdd={handleAddMarker} />
        <SearchBox onAdd={handleAddMarker} />
        <MapPlugins />
      </MapContainer>
    </>
  );
}
