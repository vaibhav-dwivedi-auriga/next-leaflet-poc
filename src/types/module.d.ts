declare module '@mapbox/leaflet-omnivore' {
  const omnivore: any;
  export default omnivore;

  export function kml(url: string) {
    throw new Error('Function not implemented.');
  }
}