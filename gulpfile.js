const gulp = require('gulp');
const sass = require('gulp-sass')(require('sass-embedded'));
const browserSync = require('browser-sync').create();
const browser = require("browser-sync");
const sourcemaps= require('gulp-sourcemaps');
const panini = require('panini');
const fs = require('fs');
const yaml = require('js-yaml');
const named = require("vinyl-named");
const rimraf = require('rimraf');
const yargs = require('yargs');
const webpack = require('webpack');
const webpackStream = require('webpack-stream');

const includePaths = [
  'node_modules/foundation-sites/scss',
  'node_modules/motion-ui/src'
];

// Load settings from settings.yml
const { PATHS } = loadConfig();

// Check for --production flag
const PRODUCTION = !!(yargs.argv.production);

let webpackConfig = {
  mode: (PRODUCTION ? 'production' : 'development'),
  optimization: {
    minimize: true,
  },
  devtool: !PRODUCTION && 'source-map'
}

// Delete the "dist" folder
async function removeDist() {
  const deletion = await rimraf.native(PATHS.dist, {preserveRoot: false});
  console.log("Clean finished:" +deletion);
}
function loadConfig() {
  let ymlFile = fs.readFileSync('config.yml', 'utf8');
  return yaml.load(ymlFile);
}
function copy() {
  return gulp.src(PATHS.assets, {encoding:false})
      .pipe(gulp.dest(PATHS.dist + '/assets'));
}
function copySlick() {
    return gulp.src(PATHS.slick, {encoding:false})
        .pipe(gulp.dest(PATHS.dist + '/assets/css/fonts'));
}
function sassBuild() {
  return gulp.src(['src/assets/scss/app.scss'])
      .pipe(sourcemaps.init())
      .pipe(sass({
        includePaths : includePaths,
        outputStyle  : 'compressed'
      }).on('error', sass.logError))
      .pipe(sourcemaps.write('.'))
      .pipe(gulp.dest('dist/assets/css'));
}
function jsBuild() {
  return gulp.src(PATHS.entries)
      .pipe(named())
      .pipe(sourcemaps.init())
      .pipe(webpackStream(webpackConfig, webpack))
      .pipe(sourcemaps.write('../js'))
      .pipe(gulp.dest('dist/assets/js'));
}

// Load updated HTML templates and partials into Panini
function resetPages(done) {
  panini.refresh();
  done();
}
function pages() {
  return gulp.src(['src/pages/**/*.html'])
      .pipe(panini({
        root: 'src/pages/',
        layouts: 'src/layouts/',
        partials: 'src/partials/',
        helpers: 'src/helpers/',
        data: 'src/data/'
      }))
      .pipe(gulp.dest('dist/'));
}

function serve() {
  browserSync.init({watch: true, server : {baseDir: "./dist"}});
  gulp.watch("src/assets/scss/**/*.scss").on('change', gulp.series(sassBuild, browser.reload));
  gulp.watch("src/assets/js/**/*.js").on('change', gulp.series(jsBuild, browser.reload));
  gulp.watch('src/pages/**/*.html').on('change', gulp.series(resetPages, pages, browser.reload));
  gulp.watch(['src/{layouts,partials,helpers,data}/**/*']).on('change', gulp.series(resetPages, pages, browser.reload));
}

gulp.task('clean', removeDist);
gulp.task('sass', sassBuild);
gulp.task('jscript', jsBuild);
gulp.task('page', pages);
gulp.task('copyAssets', copy);
gulp.task('copySlickFonts', copySlick);

// Build the "dist" folder by running all of the below tasks
gulp.task('live', gulp.series('clean', gulp.parallel('copyAssets','jscript', 'copySlickFonts', 'page'), 'sass'));
gulp.task('default', gulp.series('clean', gulp.parallel('copyAssets', 'jscript', 'copySlickFonts', 'page'), 'sass', serve));
