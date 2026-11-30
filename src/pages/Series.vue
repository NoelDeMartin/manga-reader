<template>
    <Page :title="series.name">
        <Form :form class="flex items-start gap-2" @submit="runCreating(createChapter())">
            <Input
                name="number"
                :placeholder="$t('chapters.number')"
                :aria-label="$t('chapters.number')"
                class="grow"
            />
            <Combobox
                name="language"
                :aria-label="$t('chapters.language')"
                :options="LANGUAGES"
                :render-option="renderLanguage"
            />
            <Input
                v-if="existingChapter"
                name="drift"
                type="number"
                :placeholder="$t('chapters.drift')"
                :aria-label="$t('chapters.drift')"
                class="w-24"
            />
            <Button submit :disabled="creating" :loading="creating">
                {{ $t('chapters.create') }}
            </Button>
        </Form>

        <ul v-if="series.chapters?.length" class="divide-y divide-gray-200 dark:divide-gray-800">
            <li
                v-for="chapter of series.chapters"
                :key="chapter.url"
                class="flex items-center gap-2 py-2 text-gray-900 dark:text-gray-100"
            >
                <Link :to="chapter.route">
                    {{ chapter.number }}
                </Link>
                <div class="flex items-center gap-1">
                    <Link
                        v-for="translation of [chapter, ...(chapter.translations ?? [])]"
                        :key="translation.url"
                        :to="translation.route"
                        class="rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700"
                    >
                        {{ renderLanguage(translation.language) }}
                        <span v-if="translation.drift !== 0" class="ml-0.5 opacity-75">
                            ({{ translation.drift > 0 ? `+${translation.drift}` : translation.drift }})
                        </span>
                    </Link>
                </div>
            </li>
        </ul>
        <p v-else class="text-gray-500">
            {{ $t('chapters.noChapters') }}
        </p>
    </Page>
</template>

<script setup lang="ts">
import { useForm, useLoading } from '@aerogel/core';
import { type ModelWithUrl } from 'soukai-bis';
import { computed, watchEffect } from 'vue';
import { z } from 'zod';

import type Series from '@/models/Series';
import { LANGUAGES, renderLanguage } from '@/utils/languages';

const { series } = defineProps<{ series: ModelWithUrl<Series> }>();
const { loading: creating, run: runCreating } = useLoading({ delay: 200 });
const form = useForm({
    number: z.string(),
    language: z.string().default('en'),
    drift: z.coerce.number().int().default(0),
});

const existingChapter = computed(() => series.chapters?.find((chapter) => chapter.number === form.number));

async function createChapter() {
    await series.loadRelationIfUnloaded('chapters');

    if (existingChapter.value) {
        await existingChapter.value.loadRelationIfUnloaded('translations');

        const alreadyExists =
            existingChapter.value.language === form.language ||
            existingChapter.value.translations?.some((translation) => translation.language === form.language);

        if (!alreadyExists) {
            await existingChapter.value.createTranslation(form.language, form.drift);
        }
    } else {
        await series.relatedChapters.create({ number: form.number, language: form.language });
    }

    form.reset();
}

watchEffect(async () => {
    await series.loadRelationIfUnloaded('chapters');

    await Promise.all((series.chapters ?? []).map((chapter) => chapter.loadRelationIfUnloaded('translations')));
});
</script>
