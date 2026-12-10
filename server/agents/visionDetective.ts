import { ItemCategory, VisionFeatureAnalysis } from '../../src/types/domain.ts';
import { analyzeItemImageWithGemini } from '../services/geminiService.ts';

export interface VisionInput {
  imageUrl?: string;
  itemName: string;
  category: ItemCategory;
  brand: string;
  color: string;
  description: string;
}

export async function runVisionDetective(input: VisionInput): Promise<VisionFeatureAnalysis> {
  return analyzeItemImageWithGemini({
    imageUrl: input.imageUrl,
    itemName: input.itemName,
    category: input.category,
    brand: input.brand || 'Unknown',
    color: input.color,
    description: input.description,
  });
}
