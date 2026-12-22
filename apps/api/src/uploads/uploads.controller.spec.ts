import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UploadsController } from './uploads.controller.js';
import type { UploadsService, UploadKind } from './uploads.service.js';
import type { EntitlementsService } from '../billing/entitlements.service.js';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator.js';

const USER: AuthenticatedUser = { id: '11111111-1111-4111-8111-111111111111', email: 'ana@example.com', role: 'USER' };

function image(size = 2048): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: 'foto.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size,
    buffer: Buffer.alloc(size),
    stream: null as never,
    destination: '',
    filename: '',
    path: '',
  };
}

function video(size = 2048): Express.Multer.File {
  return { ...image(size), originalname: 'clipe.mp4', mimetype: 'video/mp4' };
}

describe('UploadsController premium gate', () => {
  let uploads: { store: ReturnType<typeof vi.fn>; storeVideo: ReturnType<typeof vi.fn> };
  let entitlements: { assert: ReturnType<typeof vi.fn> };
  let controller: UploadsController;

  beforeEach(() => {
    uploads = {
      store: vi.fn(async () => ({ url: '/api/uploads/x.webp', type: 'IMAGE' })),
      storeVideo: vi.fn(async () => ({ url: '/api/uploads/x.mp4', type: 'VIDEO' })),
    };
    entitlements = { assert: vi.fn(async () => undefined) };
    controller = new UploadsController(
      uploads as unknown as UploadsService,
      entitlements as unknown as EntitlementsService,
    );
  });

  it('lets a user without a subscription replace the avatar', async () => {
    await controller.upload(USER, 'avatar', image());
    expect(entitlements.assert).not.toHaveBeenCalled();
    expect(uploads.store).toHaveBeenCalledWith('avatar', expect.any(Buffer), expect.objectContaining({ userId: USER.id }));
  });

  it.each<UploadKind>(['background', 'cover'])('requires VISUAL_EDITING for the %s image', async (kind) => {
    await controller.upload(USER, kind, image());
    expect(entitlements.assert).toHaveBeenCalledWith(USER.id, 'VISUAL_EDITING');
  });

  it('requires VISUAL_EDITING for the default kind when none is given', async () => {
    await controller.upload(USER, undefined, image());
    expect(entitlements.assert).toHaveBeenCalledWith(USER.id, 'VISUAL_EDITING');
  });

  it('refuses the background upload when the subscription is gone', async () => {
    entitlements.assert.mockRejectedValueOnce(new ForbiddenException('Seu período de teste terminou.'));
    await expect(controller.upload(USER, 'background', image())).rejects.toBeInstanceOf(ForbiddenException);
    expect(uploads.store).not.toHaveBeenCalled();
  });

  it('refuses the video cover before touching storage when the subscription is gone', async () => {
    entitlements.assert.mockRejectedValueOnce(new ForbiddenException('Seu período de teste terminou.'));
    await expect(controller.upload(USER, 'cover', video())).rejects.toBeInstanceOf(ForbiddenException);
    expect(uploads.storeVideo).not.toHaveBeenCalled();
  });

  it('rejects an unknown kind before checking the subscription', async () => {
    await expect(controller.upload(USER, 'hero', image())).rejects.toBeInstanceOf(BadRequestException);
    expect(entitlements.assert).not.toHaveBeenCalled();
  });
});
