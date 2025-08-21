// src/app/page.tsx
'use client';
import dynamic from 'next/dynamic'

const MapClient = dynamic(() => import('./MapClient'), { ssr: false })

export default function HomePage() {
  return <MapClient />
}
