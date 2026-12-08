<?php
// READ-ONLY export of an approved/draft plan (scenes, concepts, brief) for compiler measurements. No writes, no model call.
// Usage: php gen/export_plan.php <project_id> <out.json>
require 'C:/vivek work/next_lms_erp/vendor/autoload.php';
$app = require 'C:/vivek work/next_lms_erp/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$id = (int) ($argv[1] ?? 1);
$row = Illuminate\Support\Facades\DB::table('lms_video_projects')->where('id', $id)->first(['chapter_id', 'sub_institute_id', 'title', 'plan', 'config', 'status']);
if (!$row) { fwrite(STDERR, "no project\n"); exit(1); }
$loader = $app->make(App\Services\CoursePresentation\SourceLoader::class);
$chapter = $loader->chapter((int) $row->chapter_id, (int) $row->sub_institute_id);
$brief = $app->make(App\Services\VideoGeneration\ChapterBrief::class)->build($chapter, $loader->load($chapter));
file_put_contents($argv[2], json_encode(['status' => $row->status, 'config' => json_decode($row->config, true), 'plan' => json_decode($row->plan, true), 'brief' => $brief], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
echo "scenes=" . count((json_decode($row->plan, true)['scenes'] ?? [])) . "\n";
