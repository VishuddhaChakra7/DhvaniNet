import React from 'react';
import { MapContainer, TileLayer, Circle, Marker, Popup } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './MapView.css';

// Fix for default marker icon in Leaflet + React
import L from 'leaflet';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
    iconUrl: markerIcon,
    shadowUrl: markerShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});
L.Marker.prototype.options.icon = DefaultIcon;

const MapView = ({ species }) => {
  // Demo coordinates (Sector 7 Forest area)
  const position = [45.523062, -122.676482]; 
  
  return (
    <div className="map-panel card">
      <div className="panel-header">
        <h2 className="panel-title">Geographic Range</h2>
        {species && <span className="map-species-label">{species.name} Range</span>}
      </div>
      
      <div className="map-container-wrapper">
        <MapContainer center={position} zoom={13} scrollWheelZoom={false} style={{ height: '100%', width: '100%', borderRadius: '12px' }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <Circle 
            center={position} 
            pathOptions={{ color: '#10a37f', fillColor: '#10a37f', fillOpacity: 0.2 }} 
            radius={2000} 
          />
          <Marker position={position}>
            <Popup>
              {species?.name || "Bird Sighting"} <br /> Sector 7 Forest, High Confidence
            </Popup>
          </Marker>
        </MapContainer>
      </div>
      
      <div className="map-footer">
        <div className="range-indicator">
          <div className="range-bar"></div>
          <span>Primary Habitat Range</span>
        </div>
      </div>
    </div>
  );
};

export default MapView;