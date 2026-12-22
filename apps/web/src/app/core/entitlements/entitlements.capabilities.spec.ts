import { readCapabilities } from './entitlements.service';

describe('readCapabilities', () => {
  it('reads the feature matrix the API actually returns', () => {
    const payload = {
      features: {
        VISUAL_EDITING: true,
        AI_MEDIA_EDITING: true,
        AI_GENERATION: true,
        GALLERY_READ: true,
        GALLERY_DOWNLOAD: true,
        PROFILE_BACKGROUND_COLOR: true,
      },
    };
    const capabilities = readCapabilities(payload);
    expect(capabilities.has('VISUAL_EDITING')).toBe(true);
    expect(capabilities.has('AI_GENERATION')).toBe(true);
    expect(capabilities.has('AI_MEDIA_EDITING')).toBe(true);
  });

  it('locks every premium capability for an expired trial', () => {
    const payload = {
      features: {
        VISUAL_EDITING: false,
        AI_MEDIA_EDITING: false,
        AI_GENERATION: false,
        GALLERY_READ: true,
        GALLERY_DOWNLOAD: true,
        PROFILE_BACKGROUND_COLOR: true,
      },
    };
    expect([...readCapabilities(payload)]).toEqual([]);
  });

  it('still understands a plain list of capabilities', () => {
    expect([...readCapabilities({ capabilities: ['AI_GENERATION', 'NOPE'] })]).toEqual(['AI_GENERATION']);
    expect([...readCapabilities({ allowed: ['VISUAL_EDITING'] })]).toEqual(['VISUAL_EDITING']);
  });

  it('reads nothing out of an empty payload', () => {
    expect([...readCapabilities({})]).toEqual([]);
  });
});
