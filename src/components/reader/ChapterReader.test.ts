import { Keyboard } from '@aerogel/core';
import { mount } from '@vue/test-utils';
import { beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { type Component, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';

import SolidImageStub from '@/testing/stubs/SolidImageStub.vue';

import ChapterReader from './ChapterReader.vue';
import type { ReaderLanguageOption } from './types';

describe('ChapterReader language drift', () => {
    const EN_PAGES = Array.from({ length: 5 }, (_, index) => `https://example.com/en/page-${index + 1}.jpg`);
    const JA_PAGES = Array.from({ length: 7 }, (_, index) => `https://example.com/ja/page-${index + 1}.jpg`);
    const CA_PAGES = Array.from({ length: 4 }, (_, index) => `https://example.com/ca/page-${index + 1}.jpg`);

    const LANGUAGES: ReaderLanguageOption[] = [
        { code: 'en', label: 'English', drift: 0 },
        { code: 'ja', label: 'Japanese', drift: 2 },
        { code: 'ca', label: 'Catalan', drift: -1 },
    ];

    beforeAll(() => Keyboard.launch());

    beforeEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
        vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }));
    });

    function mountReader(props: Record<string, unknown> = {}) {
        const i18n = createI18n({
            legacy: false,
            locale: 'en',
            messages: { en: {} },
            missingWarn: false,
            fallbackWarn: false,
        });

        const wrapper = mount(ChapterReader as unknown as Component, {
            global: {
                plugins: [i18n],
                stubs: {
                    SolidImage: SolidImageStub,
                    RouterLink: { template: '<a><slot /></a>' },
                },
            },
            props: {
                seriesName: 'One Piece',
                chapterNumber: '001',
                pages: EN_PAGES,
                languages: LANGUAGES,
                activeLanguage: 'en',
                persistSettings: false,
                ...props,
            },
        });

        onTestFinished(() => wrapper.unmount());

        return wrapper;
    }

    function pressKey(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });

        document.dispatchEvent(event);

        return event;
    }

    it('adjusts the current page using drift when switching languages', async () => {
        const wrapper = mountReader();

        // Navigate to page 3 (0-indexed: 2)
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        expect(wrapper.text()).toContain('3 / 5');

        // Switch to Japanese (drift +2) -> should go to page 5 (0-indexed: 4)
        await wrapper.setProps({ activeLanguage: 'ja', pages: JA_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('5 / 7');

        // Switch to Catalan (drift -1) -> from Japanese page 5 (canonical 3), should go to page 2 (0-indexed: 1)
        await wrapper.setProps({ activeLanguage: 'ca', pages: CA_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('2 / 4');

        // Switch back to English (drift 0) -> should return to page 3
        await wrapper.setProps({ activeLanguage: 'en', pages: EN_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('3 / 5');
    });

    it('preserves pending drift page when target pages load asynchronously', async () => {
        const wrapper = mountReader();

        // Navigate to page 3 (0-indexed: 2)
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        expect(wrapper.text()).toContain('3 / 5');

        // Language changes first while container pages are still empty/loading
        await wrapper.setProps({ activeLanguage: 'ja', pages: [] });
        await nextTick();

        // Then Japanese pages finish loading
        await wrapper.setProps({ pages: JA_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('5 / 7');
    });

    it('preserves drift across consecutive language switches before pages finish loading', async () => {
        const wrapper = mountReader();

        // Navigate to page 3 (0-indexed: 2)
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        expect(wrapper.text()).toContain('3 / 5');

        // Switch to Japanese (drift +2 -> pending page 5, 0-indexed: 4) while pages are still loading
        await wrapper.setProps({ activeLanguage: 'ja', pages: [] });
        await nextTick();

        // Switch again to Catalan (drift -1 -> pending page 2, 0-indexed: 1) before Japanese pages load
        await wrapper.setProps({ activeLanguage: 'ca', pages: [] });
        await nextTick();

        // Catalan pages finish loading
        await wrapper.setProps({ pages: CA_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('2 / 4');
    });

    it('clamps the adjusted page within valid bounds', async () => {
        const wrapper = mountReader();

        // At page 1 (0-indexed: 0) in English, switching to Catalan (drift -1) clamps to page 1
        await wrapper.setProps({ activeLanguage: 'ca', pages: CA_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('1 / 4');

        // Go to page 4 (last page in Catalan, 0-indexed: 3, canonical 4)
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        expect(wrapper.text()).toContain('4 / 4');

        // Switching to a 3-page Japanese version with drift +2 clamps to last page (3 / 3)
        await wrapper.setProps({ activeLanguage: 'ja', pages: JA_PAGES.slice(0, 3) });
        await nextTick();
        expect(wrapper.text()).toContain('3 / 3');
    });

    it('resets to page 1 when switching to a different chapter', async () => {
        const wrapper = mountReader();

        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');
        expect(wrapper.text()).toContain('2 / 5');

        await wrapper.setProps({ chapterNumber: '002', activeLanguage: 'ja', pages: JA_PAGES });
        await nextTick();
        expect(wrapper.text()).toContain('1 / 7');
    });

    it('allows editing drift in ReaderSettingsMenu when canEditDrift is enabled', async () => {
        const wrapper = mountReader({
            activeLanguage: 'ja',
            drift: 2,
            canEditDrift: true,
        });

        await wrapper.find('[data-reader-settings-trigger]').trigger('click');
        await nextTick();

        expect(wrapper.text()).toContain('+2');

        await wrapper.find('button[aria-label="reader.drift.increase"]').trigger('click');
        expect(wrapper.emitted('update:drift')).toEqual([[3]]);

        await wrapper.find('button[aria-label="reader.drift.decrease"]').trigger('click');
        expect(wrapper.emitted('update:drift')).toEqual([[3], [1]]);
    });

    it('cycles through languages when pressing the "l" key', async () => {
        const wrapper = mountReader({ activeLanguage: 'en' });

        pressKey('l');
        expect(wrapper.emitted('switchLanguage')).toEqual([['ja']]);

        await wrapper.setProps({ activeLanguage: 'ja' });
        pressKey('l');
        expect(wrapper.emitted('switchLanguage')).toEqual([['ja'], ['ca']]);

        await wrapper.setProps({ activeLanguage: 'ca' });
        pressKey('l');
        expect(wrapper.emitted('switchLanguage')).toEqual([['ja'], ['ca'], ['en']]);
    });

    it('does not switch language on "l" key when fewer than two languages are available', () => {
        const wrapper = mountReader({ languages: [LANGUAGES[0]], activeLanguage: 'en' });

        pressKey('l');
        expect(wrapper.emitted('switchLanguage')).toBeUndefined();
    });

    it('navigates pages with ArrowLeft/ArrowRight in RTL and LTR modes', async () => {
        const rtlWrapper = mountReader({ initialSettings: { direction: 'rtl' } });

        pressKey('ArrowLeft');
        await nextTick();
        expect(rtlWrapper.text()).toContain('2 / 5');

        pressKey('ArrowRight');
        await nextTick();
        expect(rtlWrapper.text()).toContain('1 / 5');

        rtlWrapper.unmount();

        const ltrWrapper = mountReader({ initialSettings: { direction: 'ltr' } });

        pressKey('ArrowRight');
        await nextTick();
        expect(ltrWrapper.text()).toContain('2 / 5');

        pressKey('ArrowLeft');
        await nextTick();
        expect(ltrWrapper.text()).toContain('1 / 5');
    });

    it('navigates pages with Space, Shift+Space, PageDown, PageUp, Home, and End', async () => {
        const wrapper = mountReader();

        pressKey(' ');
        await nextTick();
        expect(wrapper.text()).toContain('2 / 5');

        pressKey(' ', { shiftKey: true });
        await nextTick();
        expect(wrapper.text()).toContain('1 / 5');

        pressKey('PageDown');
        await nextTick();
        expect(wrapper.text()).toContain('2 / 5');

        pressKey('PageUp');
        await nextTick();
        expect(wrapper.text()).toContain('1 / 5');

        pressKey('End');
        await nextTick();
        expect(wrapper.text()).toContain('5 / 5');

        pressKey('Home');
        await nextTick();
        expect(wrapper.text()).toContain('1 / 5');
    });

    it('toggles controls, fullscreen, and handles Escape shortcut', async () => {
        const requestFullscreen = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(document, 'fullscreenEnabled', {
            configurable: true,
            value: true,
        });
        Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
            configurable: true,
            value: requestFullscreen,
        });

        const wrapper = mountReader();

        // Open settings, then close with Escape
        await wrapper.find('[data-reader-settings-trigger]').trigger('click');
        await nextTick();
        expect(wrapper.find('[role="dialog"]').exists()).toBe(true);

        pressKey('Escape');
        await nextTick();
        expect(wrapper.find('[role="dialog"]').exists()).toBe(false);

        // Hide controls with 'h', then restore with Escape
        pressKey('h');
        await nextTick();
        expect(wrapper.find('header').classes()).toContain('opacity-0');

        pressKey('Escape');
        await nextTick();
        expect(wrapper.find('header').classes()).toContain('opacity-100');

        // Toggle fullscreen with 'f'
        pressKey('f');
        expect(requestFullscreen).toHaveBeenCalledTimes(1);
    });

    it('initializes at the given page prop and emits update:page on navigation and drift', async () => {
        // Arrange
        const wrapper = mountReader({ page: 2 });

        expect(wrapper.text()).toContain('3 / 5');

        // Act - Navigate
        await wrapper.find('button[aria-label="reader.nextPage"]').trigger('click');

        // Assert - Navigate
        expect(wrapper.text()).toContain('4 / 5');
        expect(wrapper.emitted('update:page')).toEqual([[3]]);

        // Act - Switch language
        await wrapper.setProps({ activeLanguage: 'ja', pages: JA_PAGES });
        await nextTick();

        // Assert - Switch language
        expect(wrapper.text()).toContain('6 / 7');
        expect(wrapper.emitted('update:page')).toEqual([[3], [5]]);
    });

    it('preserves initial page prop while pages are loading asynchronously', async () => {
        // Arrange
        const wrapper = mountReader({ page: 2, pages: undefined });

        // Act
        await wrapper.setProps({ pages: EN_PAGES });
        await nextTick();

        // Assert
        expect(wrapper.text()).toContain('3 / 5');
    });

    it('clamps out-of-bounds initial page prop once pages load', async () => {
        // Arrange
        const wrapper = mountReader({ page: 99, pages: undefined });

        // Act
        await wrapper.setProps({ pages: EN_PAGES });
        await nextTick();

        // Assert
        expect(wrapper.text()).toContain('5 / 5');
        expect(wrapper.emitted('update:page')).toEqual([[4]]);
    });

    it('emits clamped page on mount when initial page prop is out of bounds for loaded pages', () => {
        // Arrange & Act
        const wrapper = mountReader({ page: 99, pages: EN_PAGES });

        // Assert
        expect(wrapper.text()).toContain('5 / 5');
        expect(wrapper.emitted('update:page')).toEqual([[4]]);
    });

    it('syncs current page when page prop changes externally', async () => {
        // Arrange
        const wrapper = mountReader({ page: 0 });

        expect(wrapper.text()).toContain('1 / 5');

        // Act
        await wrapper.setProps({ page: 3 });
        await nextTick();

        // Assert
        expect(wrapper.text()).toContain('4 / 5');
    });

    it('does not reapply drift when activeLanguage and page change together', async () => {
        // Arrange - Japanese (drift +2) page 5 (index 4)
        const wrapper = mountReader({ activeLanguage: 'ja', pages: JA_PAGES, page: 4 });

        expect(wrapper.text()).toContain('5 / 7');

        // Act - browser Back to English (drift 0) page 3 (index 2)
        await wrapper.setProps({ activeLanguage: 'en', pages: EN_PAGES, page: 2 });
        await nextTick();

        // Assert
        expect(wrapper.text()).toContain('3 / 5');

        // Act - browser Forward back to Japanese (drift +2) page 5 (index 4)
        await wrapper.setProps({ activeLanguage: 'ja', pages: JA_PAGES, page: 4 });
        await nextTick();

        // Assert
        expect(wrapper.text()).toContain('5 / 7');
    });
});
