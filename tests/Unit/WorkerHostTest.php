<?php

declare(strict_types=1);

namespace WTFCode\Tests\Unit;

use PHPUnit\Framework\TestCase;
use WTFCode\Application\PilotOperations;

final class WorkerHostTest extends TestCase
{
    public function testHostKeyPreservesNormalNamesAndReservesSpaceForWorkerIdentity(): void
    {
        self::assertSame('scan_1', PilotOperations::workerHost('scan_1'));
        self::assertSame('host', PilotOperations::workerHost(''));
        $prefix = str_repeat('a', 100);
        $host = PilotOperations::workerHost($prefix . '1');
        self::assertNotSame($host, PilotOperations::workerHost($prefix . '2'));
        self::assertLessThanOrEqual(100, strlen($host . ':2147483647:12345678'));
    }
}
