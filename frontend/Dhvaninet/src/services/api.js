import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const api = axios.create({
  baseURL: BASE_URL,
});

export async function predictBirdSound(file) {
  const formData = new FormData();
  formData.append("file", file);

  // Retrieve user settings configurations
  const colormap = localStorage.getItem('dhvaninet_colormap') || 'VIRIDIS';
  const cnnWeight = localStorage.getItem('dhvaninet_cnn_weight') || '0.7';
  const protoWeight = localStorage.getItem('dhvaninet_proto_weight') || '0.3';

  formData.append("colormap", colormap);
  formData.append("cnn_weight", cnnWeight);
  formData.append("proto_weight", protoWeight);

  try {
    const response = await api.post('/predict', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.detail || "Prediction failed");
  }
}

export async function getSpeciesInfo(ebird_code, lat, lng) {
  try {
    const params = {};
    if (lat) params.lat = lat;
    if (lng) params.lng = lng;
    const response = await api.get(`/species/${ebird_code}`, { params });
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.detail || "Species lookup failed");
  }
}

export async function getPrototypeAudio(species_code, prototype_id) {
  try {
    const response = await api.get(
      `/prototype-audio/${species_code}/${prototype_id}`,
      { responseType: 'blob' }
    );
    return response.data;
  } catch (error) {
    throw new Error("Prototype audio not found");
  }
}

export async function getSpeciesSightings(ebird_code) {
  // Mock response for now as requested
  return { sightings: [] };
}

export async function getHistory() {
  try {
    const response = await api.get('/history');
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.detail || "History lookup failed");
  }
}

export async function getSpeciesList() {
  try {
    const response = await api.get('/species');
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.detail || "Failed to load species list");
  }
}

export async function searchExplorer(query, lat, lng) {
  try {
    const response = await api.post('/api/explore/search', { query, lat, lng });
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.detail || "Search failed");
  }
}

export async function chatExplorer(message, history, lat, lng, image_b64 = null) {
  try {
    const payload = { message, history, lat, lng };
    if (image_b64) payload.image_b64 = image_b64;
    const response = await api.post('/api/explore/chat', payload);
    return response.data;
  } catch (error) {
    throw new Error(error.response?.data?.detail || "Failed to communicate with Avian AI");
  }
}

export default api;