import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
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

        return mount(ChapterReader as unknown as Component, {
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
});
