import { describe, expect, it } from 'vitest';
import { readConfig } from './config';
describe('readConfig', () => { it('rejects missing configuration', () => { expect(() => readConfig()).toThrow('Application configuration is incomplete'); }); });
