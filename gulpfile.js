const gulp = require('gulp');

function buildIcons() {
    // Copy icon to each node directory
    gulp.src('src/nodes/acu.png')
        .pipe(gulp.dest('dist/nodes/ACM_Default_24_200_001'));

    gulp.src('src/nodes/acu.png')
        .pipe(gulp.dest('dist/nodes/ACM_Default_25_200_001'));

    gulp.src('src/nodes/acu.png')
        .pipe(gulp.dest('dist/nodes/ACM_Custom'));

    // Credential icon (lives beside the credential source so the linter can resolve it).
    gulp.src('src/credentials/acu.png')
        .pipe(gulp.dest('dist/credentials'));

    // Ship the codex files so the editor shows a docs link and categories per node.
    gulp.src('src/nodes/**/*.node.json')
        .pipe(gulp.dest('dist/nodes'));

    // Ship the bundled swagger as a fallback for building the cache on the fly.
    gulp.src('src/nodes/ACM_Default_24_200_001/swagger.json')
        .pipe(gulp.dest('dist/nodes/ACM_Default_24_200_001'));

    return gulp.src('src/nodes/ACM_Default_25_200_001/swagger.json')
        .pipe(gulp.dest('dist/nodes/ACM_Default_25_200_001'));
}

exports['build:icons'] = buildIcons;
exports.default = buildIcons;