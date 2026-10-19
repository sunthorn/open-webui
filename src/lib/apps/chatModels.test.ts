import { describe, it, expect } from 'vitest';
import { restoreChatModels } from './chatModels';

const available = ['gemini-3.7-flash'];
const defaults = ['gemini-3.7-flash'];

describe('restoreChatModels', () => {
	it('keeps saved models that still exist', () => {
		expect(restoreChatModels(['gemini-3.7-flash'], available, defaults)).toEqual(['gemini-3.7-flash']);
	});
	it('replaces a model that no longer exists (old "axi" chats) with the default', () => {
		expect(restoreChatModels(['axi'], available, defaults)).toEqual(['gemini-3.7-flash']);
	});
	it('drops only the missing ones when some still exist', () => {
		expect(restoreChatModels(['axi', 'gemini-3.7-flash'], available, defaults)).toEqual(['gemini-3.7-flash']);
	});
	it('leaves the saved list alone when nothing better is available', () => {
		expect(restoreChatModels(['axi'], [], defaults)).toEqual(['axi']);
		expect(restoreChatModels(['axi'], available, [])).toEqual(['axi']);
	});
	it('ignores blank entries', () => {
		expect(restoreChatModels([''], available, defaults)).toEqual(['gemini-3.7-flash']);
	});
});
