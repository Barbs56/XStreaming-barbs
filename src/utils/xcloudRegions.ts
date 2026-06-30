import {getSettings} from '../store/settingStore';
import {getStreamToken} from '../store/streamTokenStore';
import type {StreamingRegion} from '../tokens/streamingtoken';

export function getRegionSpoofHeaders(): Record<string, string> {
  const ip = getSettings().force_region_ip?.trim();
  if (!ip) {
    return {};
  }
  return {
    'x-forwarded-for': ip,
    'X-Forwarded-For': ip,
  };
}

export function getXCloudRegionsFromStore(): StreamingRegion[] {
  const stored = getStreamToken();
  return stored?.xCloudToken?.data?.offeringSettings?.regions ?? [];
}

export function getXCloudFallbackRegionNames(): string[] {
  const settings = getSettings();
  if (settings.xcloud_auto_fallback_regions === false) {
    return [];
  }

  const regions = getXCloudRegionsFromStore();
  if (!regions.length) {
    return [];
  }

  const primaryName =
    settings.signaling_cloud_name ||
    regions.find(r => r.isDefault)?.name ||
    regions[0]?.name;

  return regions.map(r => r.name).filter(name => name && name !== primaryName);
}

export function getActiveXCloudRegionLabel(): string {
  const settings = getSettings();
  if (settings.signaling_cloud_name) {
    return settings.signaling_cloud_name;
  }

  const regions = getXCloudRegionsFromStore();
  const defaultRegion = regions.find(r => r.isDefault) || regions[0];
  return defaultRegion?.name || '';
}
