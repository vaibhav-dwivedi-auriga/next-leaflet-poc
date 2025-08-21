// src/app/layout.tsx
import './globals.css'
// import 'leaflet/dist/leaflet.css'
// import 'leaflet-defaulticon-compatibility/dist/leaflet-defaulticon-compatibility.webpack.css'
// import 'leaflet-draw/dist/leaflet.draw.css'
// import 'react-leaflet-cluster/dist/assets/MarkerCluster.css'
// import 'react-leaflet-cluster/dist/assets/MarkerCluster.Default.css'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <svg xmlns="http://www.w3.org/2000/svg" style={{ display: "none" }}>
    <symbol id="icon-default" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" fill="#2E86DE" />
      <circle cx="12" cy="12" r="4" fill="white" />
    </symbol>

    <symbol id="icon-click" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" fill="#E74C3C" />
      <circle cx="12" cy="12" r="4" fill="white" />
    </symbol>
  </svg>
        {children}</body>
    </html>
  )
}
