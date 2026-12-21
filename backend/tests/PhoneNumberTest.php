<?php

use App\Modules\FaSr\Support\PhoneNumber;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\Validator;
use PHPUnit\Framework\TestCase;

final class PhoneNumberTest extends TestCase
{
    protected function setUp(): void
    {
        require_once __DIR__.'/../vendor/autoload.php';
        $app = require __DIR__.'/../bootstrap/app.php';
        $app->make(Kernel::class)->bootstrap();
    }

    protected function tearDown(): void
    {
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    public function test_myanmar_mobile_numbers_pass_through_unchanged(): void
    {
        self::assertSame('09777123456', PhoneNumber::normalize('09777123456'));
        self::assertSame('09987654321', PhoneNumber::normalize('09987654321'));
        self::assertTrue(PhoneNumber::isStandard('09777123456'));
        self::assertTrue(PhoneNumber::isAcceptable('09777123456'));
    }

    public function test_bare_myanmar_international_gets_plus_prefix(): void
    {
        self::assertSame('+959777123456', PhoneNumber::normalize('959777123456'));
        self::assertSame('+95987654321', PhoneNumber::normalize('95987654321'));
        self::assertTrue(PhoneNumber::isStandard('+959777123456'));
    }

    public function test_landlines_are_accepted(): void
    {
        self::assertSame('012345678', PhoneNumber::normalize('012345678'));
        self::assertTrue(PhoneNumber::isStandard('012345678'));
        self::assertSame('01234567', PhoneNumber::normalize('01-234-567'));
        self::assertTrue(PhoneNumber::isStandard('01234567'));
    }

    public function test_international_e164_numbers_are_accepted(): void
    {
        self::assertSame('+85512345678', PhoneNumber::normalize('+85512345678'));
        self::assertTrue(PhoneNumber::isStandard('+85512345678'));
        self::assertSame('+14155552671', PhoneNumber::normalize('+1 415-555-2671'));
        self::assertTrue(PhoneNumber::isStandard('+14155552671'));
    }

    public function test_double_zero_prefix_converts_to_plus(): void
    {
        self::assertSame('+959777123456', PhoneNumber::normalize('00959777123456'));
        self::assertSame('+85512345678', PhoneNumber::normalize('00-855-12-345-678'));
        self::assertTrue(PhoneNumber::isStandard('+959777123456'));
    }

    public function test_burmese_digits_convert_to_ascii(): void
    {
        self::assertSame('09777123456', PhoneNumber::normalize('၀၉၇၇၇၁၂၃၄၅၆'));
        self::assertSame('+959777123456', PhoneNumber::normalize('+၉၅၉၇၇၇၁၂၃၄၅၆'));
        self::assertSame('09777123456', PhoneNumber::normalize('၀၉ ၇၇၇-၁၂၃-၄၅၆'));
    }

    public function test_separators_are_stripped(): void
    {
        self::assertSame('09777123456', PhoneNumber::normalize('09 777 123 456'));
        self::assertSame('09777123456', PhoneNumber::normalize('09-777-123-456'));
        self::assertSame('09777123456', PhoneNumber::normalize('(09) 777.123.456'));
    }

    public function test_unusual_digit_strings_are_storable_but_not_standard(): void
    {
        self::assertSame('12345', PhoneNumber::normalize('12345'));
        self::assertFalse(PhoneNumber::isStandard('12345'));
        self::assertTrue(PhoneNumber::isAcceptable('12345'));

        self::assertSame('091234', PhoneNumber::normalize('0912 34'));
        self::assertFalse(PhoneNumber::isStandard('091234'));
        self::assertTrue(PhoneNumber::isAcceptable('091234'));
    }

    public function test_malformed_inputs_are_not_acceptable(): void
    {
        self::assertNull(PhoneNumber::normalize('abc'));
        self::assertNull(PhoneNumber::normalize('N/A'));
        self::assertNull(PhoneNumber::normalize('+'));
        self::assertFalse(PhoneNumber::isAcceptable(PhoneNumber::normalize('a9b')));
        self::assertFalse(PhoneNumber::isAcceptable('123'));
        self::assertFalse(PhoneNumber::isAcceptable(null));
    }

    public function test_validation_rule_reports_field_specific_errors(): void
    {
        $rules = ['customer_phone' => ['required', 'string', 'max:40', PhoneNumber::rule()]];

        $valid = Validator::make(['customer_phone' => '+959777123456'], $rules);
        self::assertFalse($valid->fails());

        $invalid = Validator::make(['customer_phone' => 'ab-cd'], $rules);
        self::assertTrue($invalid->fails());
        self::assertArrayHasKey('customer_phone', $invalid->errors()->toArray());
        self::assertStringContainsString('phone number', $invalid->errors()->first('customer_phone'));

        $missing = Validator::make([], $rules);
        self::assertTrue($missing->fails());
        self::assertStringContainsString('required', $missing->errors()->first('customer_phone'));

        $unusual = Validator::make(['customer_phone' => '12345'], $rules);
        self::assertFalse($unusual->fails());
    }
}
