<template>
    <div
        ref="rootRef"
        :class="[
            'relative flex h-dvh w-full flex-col overflow-hidden transition-colors',
            settings.theme === 'dark' ? 'bg-neutral-950 text-neutral-100' : 'bg-neutral-100 text-neutral-900',
        ]"
    >
        <ReaderToolbar
            :series-name="seriesName"
            :chapter-number="chapterNumber"
            :series-route="seriesRoute"
            :languages="languages"
            :active-language="activeLanguage"
            :drift="drift"
            :can-edit-drift="canEditDrift"
            :uploading="uploading"
            :visible="effectiveControlsVisible"
            :settings="settings"
            :settings-open="settingsOpen"
            :is-fullscreen="isFullscreen"
            :can-fullscreen="canFullscreen"
            @back="$emit('back')"
            @switch-language="$emit('switchLanguage', $event)"
            @upload="$emit('upload', $event)"
            @update:settings="updateSettings"
            @update:settings-open="settingsOpen = $event"
            @update:drift="$emit('update:drift', $event)"
            @toggle-fullscreen="toggleFullscreen"
        />

        <ReaderCanvas
            ref="canvasRef"
            :pages="pages"
            :current-page="currentPage"
            :secondary-page="secondaryPage"
            :page-step="pageStep"
            :chapter-number="chapterNumber"
            :series-route="seriesRoute"
            :next-chapter="nextChapter"
            :settings="settings"
            :uploading="uploading"
            :controls-visible="effectiveControlsVisible"
            @previous="goPrevious"
            @next="goNext"
            @toggle-controls="toggleControls"
            @update:current-page="currentPage = $event"
            @upload="$emit('upload', $event)"
        />

        <ReaderNavigationBar
            :current-page="currentPage"
            :secondary-page="secondaryPage"
            :total-pages="pages?.length ?? 0"
            :mode="settings.mode"
            :direction="settings.direction"
            :theme="settings.theme"
            :visible="effectiveControlsVisible"
            :previous-chapter="previousChapter"
            :next-chapter="nextChapter"
            @previous="goPrevious"
            @next="goNext"
            @go-to="goToPage"
        />
    </div>
</template>

<script setup lang="ts">
import { useKeyboardShortcut } from '@aerogel/core';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { RouteLocationRaw } from 'vue-router';

import ReaderCanvas from './ReaderCanvas.vue';
import ReaderNavigationBar from './ReaderNavigationBar.vue';
import ReaderToolbar from './ReaderToolbar.vue';
import type { ReaderChapterLink, ReaderLanguageOption, ReaderSettings } from './types';

const SETTINGS_STORAGE_KEY = 'manga-reader:settings';

const DEFAULT_SETTINGS: ReaderSettings = {
    mode: 'single',
    direction: 'rtl',
    fit: 'contain',
    theme: 'dark',
};

const props = withDefaults(
    defineProps<{
        seriesName: string;
        chapterNumber: string;
        seriesRoute?: RouteLocationRaw | null;
        pages?: string[];
        page?: number;
        languages?: ReaderLanguageOption[];
        activeLanguage?: string;
        drift?: number;
        canEditDrift?: boolean;
        uploading?: boolean;
        previousChapter?: ReaderChapterLink | null;
        nextChapter?: ReaderChapterLink | null;
        initialSettings?: Partial<ReaderSettings>;
        persistSettings?: boolean;
    }>(),
    {
        seriesRoute: null,
        pages: undefined,
        page: 0,
        languages: () => [],
        activeLanguage: '',
        drift: 0,
        canEditDrift: false,
        uploading: false,
        previousChapter: null,
        nextChapter: null,
        initialSettings: undefined,
        persistSettings: true,
    },
);

const emit = defineEmits<{
    back: [];
    switchLanguage: [language: string];
    upload: [files: File[]];
    'update:page': [page: number];
    'update:drift': [drift: number];
}>();

function loadStoredSettings(): ReaderSettings {
    if (!props.persistSettings || typeof window === 'undefined') {
        return { ...DEFAULT_SETTINGS, ...props.initialSettings };
    }

    try {
        const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);

        if (!raw) {
            return { ...DEFAULT_SETTINGS, ...props.initialSettings };
        }

        const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
        const merged = {
            ...DEFAULT_SETTINGS,
            ...parsed,
            ...props.initialSettings,
        };

        return {
            ...merged,
            mode: merged.mode === 'double' ? 'double' : 'single',
        };
    } catch {
        return { ...DEFAULT_SETTINGS, ...props.initialSettings };
    }
}

const rootRef = ref<HTMLElement | null>(null);
const canvasRef = ref<InstanceType<typeof ReaderCanvas> | null>(null);
const settings = ref<ReaderSettings>(loadStoredSettings());
const currentPage = ref(resolvePage(props.page));
const controlsVisible = ref(true);
const settingsOpen = ref(false);
const isFullscreen = ref(false);
const isWideViewport = ref(typeof window !== 'undefined' ? window.innerWidth >= 768 : true);

const canFullscreen = computed(() => typeof document !== 'undefined' && Boolean(document.fullscreenEnabled));

const isDoubleActive = computed(() => settings.value.mode === 'double' && isWideViewport.value);

const pageStep = computed(() => (isDoubleActive.value ? 2 : 1));

const secondaryPage = computed<number | null>(() => {
    if (!isDoubleActive.value) {
        return null;
    }

    const total = props.pages?.length ?? 0;

    return currentPage.value + 1 < total ? currentPage.value + 1 : null;
});

const effectiveControlsVisible = computed(() => {
    if (!props.pages?.length || props.uploading || settingsOpen.value) {
        return true;
    }

    return controlsVisible.value;
});

function updateSettings(next: ReaderSettings) {
    settings.value = next;

    if (props.persistSettings && typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
        } catch {
            // Ignore storage quota errors
        }
    }
}

function clampPage(index: number): number {
    const total = props.pages?.length ?? 0;

    if (total === 0) {
        return 0;
    }

    return Math.max(0, Math.min(index, total - 1));
}

function resolvePage(index: number): number {
    return props.pages === undefined ? Math.max(0, index) : clampPage(index);
}

function goToPage(index: number) {
    const target = clampPage(index);

    currentPage.value = target;
    canvasRef.value?.scrollToPage(target);
}

function goNext() {
    const total = props.pages?.length ?? 0;

    if (total === 0) {
        return;
    }

    const nextIndex = currentPage.value + pageStep.value;

    if (nextIndex < total) {
        goToPage(nextIndex);
    }
}

function goPrevious() {
    if (currentPage.value <= 0) {
        return;
    }

    goToPage(Math.max(0, currentPage.value - pageStep.value));
}

function toggleControls() {
    if (settingsOpen.value) {
        settingsOpen.value = false;

        return;
    }

    controlsVisible.value = !controlsVisible.value;
}

async function toggleFullscreen() {
    if (!canFullscreen.value || !rootRef.value) {
        return;
    }

    try {
        if (document.fullscreenElement) {
            await document.exitFullscreen();
        } else {
            await rootRef.value.requestFullscreen();
        }
    } catch {
        // Ignore fullscreen permission errors
    }
}

function handleFullscreenChange() {
    isFullscreen.value = Boolean(document.fullscreenElement);
}

function handleResize() {
    isWideViewport.value = window.innerWidth >= 768;
}

useKeyboardShortcut('ArrowLeft', () => (settings.value.direction === 'rtl' ? goNext() : goPrevious()));
useKeyboardShortcut('ArrowRight', () => (settings.value.direction === 'rtl' ? goPrevious() : goNext()));
useKeyboardShortcut(' ', goNext);
useKeyboardShortcut('Shift+ ', goPrevious);
useKeyboardShortcut('PageDown', goNext);
useKeyboardShortcut('PageUp', goPrevious);

useKeyboardShortcut('Home', () => goToPage(0));
useKeyboardShortcut('End', () => goToPage((props.pages?.length ?? 1) - 1));
useKeyboardShortcut('h', toggleControls);
useKeyboardShortcut('f', toggleFullscreen);
useKeyboardShortcut('l', cycleLanguage);
useKeyboardShortcut('Escape', () => {
    if (settingsOpen.value) {
        settingsOpen.value = false;
    } else if (!controlsVisible.value) {
        controlsVisible.value = true;
    }
});

function cycleLanguage() {
    if (props.languages.length <= 1) {
        return;
    }

    const currentIndex = props.languages.findIndex((language) => language.code === props.activeLanguage);
    const nextLanguage = props.languages[(currentIndex + 1) % props.languages.length];

    if (nextLanguage) {
        emit('switchLanguage', nextLanguage.code);
    }
}

const pendingLanguagePage = ref<number | null>(null);

function getLanguageDrift(code: string): number {
    return props.languages.find((language) => language.code === code)?.drift ?? 0;
}

watch(currentPage, (page) => {
    emit('update:page', page);
});

function syncPage(index: number) {
    const target = resolvePage(index);

    if (target !== currentPage.value) {
        currentPage.value = target;
        nextTick(() => canvasRef.value?.scrollToPage(target));
    }
}

watch(
    [() => props.chapterNumber, () => props.activeLanguage, () => props.pages, () => props.page],
    ([nextChapter, nextLanguage, nextPages, nextPage], [prevChapter, prevLanguage, , prevPage]) => {
        if (nextChapter !== prevChapter) {
            pendingLanguagePage.value = null;
            currentPage.value = resolvePage(nextPage);

            return;
        }

        const pageChanged = nextPage !== prevPage;
        const languageChanged = Boolean(prevLanguage && nextLanguage !== prevLanguage);

        if (pageChanged && languageChanged) {
            pendingLanguagePage.value = null;
            syncPage(nextPage);

            return;
        }

        if (languageChanged) {
            const prevDrift = getLanguageDrift(prevLanguage);
            const nextDrift = getLanguageDrift(nextLanguage);
            const basePage = pendingLanguagePage.value ?? currentPage.value;

            pendingLanguagePage.value = Math.max(0, basePage + (nextDrift - prevDrift));
        } else if (pageChanged && pendingLanguagePage.value === null) {
            syncPage(nextPage);
        }

        if (!nextPages?.length) {
            if (nextPages !== undefined && pendingLanguagePage.value === null) {
                currentPage.value = 0;
            }

            return;
        }

        if (pendingLanguagePage.value !== null) {
            const target = clampPage(pendingLanguagePage.value);

            pendingLanguagePage.value = null;
            currentPage.value = target;
            nextTick(() => canvasRef.value?.scrollToPage(target));

            return;
        }

        if (currentPage.value >= nextPages.length) {
            currentPage.value = clampPage(currentPage.value);
        }
    },
);

onMounted(() => {
    window.addEventListener('resize', handleResize);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    if (props.pages !== undefined && currentPage.value !== props.page) {
        emit('update:page', currentPage.value);
    }
});

onBeforeUnmount(() => {
    window.removeEventListener('resize', handleResize);
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
});
</script>
