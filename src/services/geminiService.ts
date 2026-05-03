import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface DJSuggestion {
  key: string;
  energy: string;
  vibe: string;
  transitionTips: string[];
  compatibleGenres: string[];
}

export async function getDJSuggestions(bpm: number, trackName?: string): Promise<DJSuggestion | null> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze a track with ${bpm} BPM${trackName ? ` titled "${trackName}"` : ""}. Provide DJ-specific insights.`,
      config: {
        systemInstruction: "You are a world-class DJ and music theorist. Provide harmonic mixing advice, energy levels, and transition tips in JSON format.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            key: { type: Type.STRING, description: "Estimated musical key (e.g., 4A, 8B)" },
            energy: { type: Type.STRING, description: "Energy level from 1-10" },
            vibe: { type: Type.STRING, description: "Description of the track's vibe" },
            transitionTips: { 
              type: Type.ARRAY, 
              items: { type: Type.STRING },
              description: "Tips for mixing this track"
            },
            compatibleGenres: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Genres that mix well with this BPM"
            }
          },
          required: ["key", "energy", "vibe", "transitionTips", "compatibleGenres"]
        }
      }
    });

    const text = response.text;
    if (!text) return null;
    return JSON.parse(text) as DJSuggestion;
  } catch (error) {
    console.error("Error getting DJ suggestions:", error);
    return null;
  }
}

export interface BeatGridData {
  offset: number;
  confidence: number;
  gridPoints: number[];
}

export async function analyzeBeatGrid(bpm: number, trackName: string): Promise<BeatGridData | null> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze the beat grid for a ${bpm} BPM track titled "${trackName}". Provide a theoretical grid offset and confidence score.`,
      config: {
        systemInstruction: "You are an expert audio engineer. Provide beat grid analysis in JSON format.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            offset: { type: Type.NUMBER, description: "Grid offset in milliseconds" },
            confidence: { type: Type.NUMBER, description: "Confidence score from 0-1" },
            gridPoints: { 
              type: Type.ARRAY, 
              items: { type: Type.NUMBER },
              description: "First 10 beat positions in seconds"
            }
          },
          required: ["offset", "confidence", "gridPoints"]
        }
      }
    });

    const text = response.text;
    if (!text) return null;
    return JSON.parse(text) as BeatGridData;
  } catch (error) {
    console.error("Error analyzing beat grid:", error);
    return null;
  }
}
