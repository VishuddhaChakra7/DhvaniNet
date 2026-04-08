import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const api = axios.create({
  baseURL: BASE_URL,
});

export async function predictBirdSound(file) {
  const formData = new FormData();
  formData.append("file", file);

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

export async function getSpeciesInfo(ebird_code) {
  try {
    const response = await api.get(`/species/${ebird_code}`);
    return response.data;
  } catch (error) {
    throw new Error("Species lookup failed");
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

export default api;