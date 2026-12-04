<template>
    <footer v-if="$app.versionUrl" class="p-2">
        <div class="m-auto flex max-w-(--breakpoint-lg) flex-row items-center justify-center gap-2">
            <Link
                size="small"
                :href="$app.sourceUrl"
            >
                {{ $td('footer.source', 'source')}}
            </Link>
            <Link
                size="small"
                :href="$app.versionUrl"
            >
                {{ $app.versionName }}
            </Link>
        </div>
    </footer>
</template>
