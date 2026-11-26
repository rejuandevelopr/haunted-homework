import { validatePack } from '@hlk/kit';
import { describe, expect, it } from 'vitest';
import showcase from '@hlk/kit/content/showcase-fractions.json';
import type { PackRequest } from '../rules/packRequest';
import { planBoot } from './bootPlan';
import type { PackLoadFailure, PackLoadResult } from './packLoader';

const checked = validatePack(showcase);
if (!checked.ok) throw new Error('showcase must be valid');
const pack = checked.pack;

const ok = (packId: string | null): PackLoadResult => ({ ok: true, pack, packId });
const failed = (reason: PackLoadFailure): PackLoadResult => ({ ok: false, reason, messages: ['raw technical message'] });

const showcaseRequest: PackRequest = { kind: 'showcase' };
const bundled: PackRequest = { kind: 'bundled', name: 'solar-system' };
const remote: PackRequest = { kind: 'remote', id: 'AbCdEfGhIj' };
const badId: PackRequest = { kind: 'badId', raw: 'bad!id' };

describe('planBoot', () => {
  it('starts the showcase pack and marks it in the picker', () => {
    expect(planBoot(showcaseRequest, ok(null))).toEqual({ action: 'start', pack, options: { bundledName: 'showcase-fractions' } });
  });

  it('starts a bundled pack and marks it in the picker', () => {
    expect(planBoot(bundled, ok(null))).toEqual({ action: 'start', pack, options: { bundledName: 'solar-system' } });
  });

  it('starts a remote pack with its id, so the Séance link carries the right pack', () => {
    expect(planBoot(remote, ok('AbCdEfGhIj'))).toEqual({ action: 'start', pack, options: { remotePackId: 'AbCdEfGhIj' } });
  });

  it('falls back to the picker for every way a shared lesson can fail', () => {
    const reasons: PackLoadFailure[] = ['network', 'notFound', 'tooLarge', 'notJson', 'badId', 'invalid'];
    for (const reason of reasons) {
      for (const request of [remote, badId]) {
        const plan = planBoot(request, failed(reason));
        expect(plan.action, `${reason} ${request.kind}`).toBe('fallback');
        if (plan.action !== 'fallback') continue;
        expect(plan.options.bundledName).toBe('showcase-fractions');
        expect(plan.options.remotePackId).toBeUndefined();
        expect(plan.options.pickerNotice?.length).toBeGreaterThan(10);
      }
    }
  });

  it('keeps the raw reason and messages out of the line the player sees', () => {
    const plan = planBoot(remote, { ok: false, reason: 'invalid', messages: ['questions[3].options: duplicate'] });
    if (plan.action !== 'fallback') throw new Error('expected a fallback');
    expect(plan.options.pickerNotice).not.toContain('questions[');
    expect(plan.details.join(' ')).toContain('questions[3].options: duplicate');
  });

  it('shows the error screen when a bundled or showcase pack is broken', () => {
    expect(planBoot(bundled, failed('invalid'))).toEqual({ action: 'error', messages: ['raw technical message'] });
    expect(planBoot(showcaseRequest, failed('invalid')).action).toBe('error');
  });
});
