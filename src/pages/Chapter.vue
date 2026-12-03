<template>
    <ChapterReader
        :series-name="series.name"
        :chapter-number="activeChapter?.number ?? chapter.number"
        :series-route="seriesRoute"
        :pages="pages"
        :page="currentPage"
        :languages="languageOptions"
        :active-language="activeLanguage"
        :drift="activeChapter?.drift ?? 0"
        :can-edit-drift="activeChapter !== null && activeChapter !== chapter"
        :uploading="uploading"
        :previous-chapter="previousChapter"
        :next-chapter="nextChapter"
        @switch-language="switchLanguage"
        @update:page="updatePage"
        @update:drift="updateDrift"
        @upload="uploadPages"
    />
</template>

<script setup lang="ts">
import { useLoading } from '@aerogel/core';
import { computedModelAttribute } from '@aerogel/reactivity';
import { isLocalUrl, type ModelWithUrl } from 'soukai-bis';
import { computed, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import ChapterReader from '@/components/reader/ChapterReader.vue';
import type { ReaderChapterLink, ReaderLanguageOption } from '@/components/reader/types';
import type Chapter from '@/models/Chapter';
import type Series from '@/models/Series';
import { renderLanguage } from '@/utils/languages';

const { series, chapter } = defineProps<{ series: ModelWithUrl<Series>; chapter: ModelWithUrl<Chapter> }>();
const route = useRoute();
const router = useRouter();
const { loading: uploading, run: runUploading } = useLoading({ delay: 200 });

const availableLanguages = computed(() => [chapter, ...(chapter.translations ?? [])]);
const languageOptions = computed<ReaderLanguageOption[]>(() =>
    availableLanguages.value.map((item) => ({
        code: item.language,
        label: renderLanguage(item.language),
        drift: item.drift,
    })),
);

const requestedLanguage = computed(() => (typeof route.query.language === 'string' ? route.query.language : null));

const activeChapter = computed(() => {
    if (!requestedLanguage.value || requestedLanguage.value === chapter.language) {
        return chapter;
    }

    if (chapter.translations === undefined) {
        return null;
    }

    return chapter.translations.find((translation) => translation.language === requestedLanguage.value) ?? chapter;
});

const activeLanguage = computed(() => activeChapter.value?.language ?? requestedLanguage.value ?? chapter.language);

const currentPage = computed(() => parsePageQuery(route.query.page));

const pages = computedModelAttribute(() => activeChapter.value, 'pageUrls');

const seriesRoute = computed(() => ({
    name: 'series',
    params: { series: series.requireSlug() },
    query: isLocalUrl(series.url) ? undefined : { url: series.url },
}));

const sortedChapters = computed(() =>
    [...(series.chapters ?? [])].sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })),
);

const currentChapterIndex = computed(() => sortedChapters.value.findIndex((item) => item.url === chapter.url));

const previousChapter = computed<ReaderChapterLink | null>(() => {
    const prev = currentChapterIndex.value > 0 ? sortedChapters.value[currentChapterIndex.value - 1] : null;

    if (!prev) {
        return null;
    }

    return {
        number: prev.number,
        to: prev.route,
    };
});

const nextChapter = computed<ReaderChapterLink | null>(() => {
    const next =
        currentChapterIndex.value >= 0 && currentChapterIndex.value < sortedChapters.value.length - 1
            ? sortedChapters.value[currentChapterIndex.value + 1]
            : null;

    if (!next) {
        return null;
    }

    return {
        number: next.number,
        to: next.route,
    };
});

function parsePageQuery(value: unknown): number {
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
        return 0;
    }

    const parsed = Number(value);

    return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed - 1 : 0;
}

async function updatePage(page: number) {
    const nextPage = page > 0 ? String(page + 1) : undefined;
    const currentPageQuery = typeof route.query.page === 'string' ? route.query.page : undefined;

    if (nextPage === currentPageQuery) {
        return;
    }

    const { page: _, ...query } = route.query;

    await router.replace({
        name: 'chapter',
        params: route.params,
        query: nextPage ? { ...query, page: nextPage } : query,
    });
}

async function switchLanguage(language: string) {
    const target = availableLanguages.value.find((c) => c.language === language);

    if (!target || target.language === activeLanguage.value) {
        return;
    }

    const { language: _, ...query } = route.query;

    await router.push({
        name: 'chapter',
        params: route.params,
        query: target === chapter ? query : { ...query, language: target.language },
    });
}

async function updateDrift(drift: number) {
    await activeChapter.value?.update({ drift });
}

async function uploadPages(files: File[]) {
    if (files.length === 0) {
        return;
    }

    await runUploading(uploadFiles(files));
}

async function uploadFiles(files: File[]) {
    if (!activeChapter.value) {
        return;
    }

    await activeChapter.value.loadRelationIfUnloaded('container');

    for (const file of files) {
        await activeChapter.value.relatedContainer.uploadFile(file);
    }
}

watchEffect(async () => {
    await Promise.all([
        chapter.loadRelationIfUnloaded('series'),
        chapter.loadRelationIfUnloaded('translations'),
        series.loadRelationIfUnloaded('chapters'),
    ]);
});
</script>
