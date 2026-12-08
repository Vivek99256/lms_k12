<?php
// READ-ONLY export of the chapter brief the production planner already builds (concepts, definitions, objectives, textbook evidence).
// Uses the existing loaders; writes only into the POC folder. Usage: php gen/export_brief.php <project_id> <out.json>
require 'C:/vivek work/next_lms_erp/vendor/autoload.php';
$app = require 'C:/vivek work/next_lms_erp/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$id = (int) ($argv[1] ?? 1);
$row = Illuminate\Support\Facades\DB::table('lms_video_projects')->where('id', $id)->first(['chapter_id', 'sub_institute_id', 'title']);
if (!$row) { fwrite(STDERR, "no project\n"); exit(1); }
$loader = $app->make(App\Services\CoursePresentation\SourceLoader::class);
$chapter = $loader->chapter((int) $row->chapter_id, (int) $row->sub_institute_id);
$brief = $app->make(App\Services\VideoGeneration\ChapterBrief::class)->build($chapter, $loader->load($chapter));
file_put_contents($argv[2], json_encode($brief, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
echo 'concepts=' . count($brief['concepts']) . ' outcomes=' . count($brief['outcomes']) . ' textbook_chars=' . strlen($brief['textbook']) . "\n";
