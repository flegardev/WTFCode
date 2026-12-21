<?php

declare(strict_types=1);
define('WTF_CODE_NO_SESSION', true);
require_once __DIR__ . '/../bootstrap.php';
if (PHP_SAPI !== 'cli') exit(2);
try {
    exit(\WTFCode\Application\PilotOperations::hasFreshWorker((string) gethostname()) ? 0 : 1);
} catch (Throwable) { exit(1); }
