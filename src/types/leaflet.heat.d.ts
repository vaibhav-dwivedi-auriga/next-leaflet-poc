declare module 'leaflet.heat' {
  import * as L from 'leaflet';
  export function heatLayer(
    latlngs: L.LatLngExpression[] | [number, number, number?][],
    options?: { radius?: number; blur?: number; maxZoom?: number }
  ): L.Layer;
}
