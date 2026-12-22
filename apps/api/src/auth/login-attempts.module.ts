import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LoginAttemptsService } from './login-attempts.service';
import {
  LoginAttempt,
  LoginAttemptSchema,
} from './schemas/login-attempt.schema';

/** On its own, because both signing in and resetting a password (users/) need it. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LoginAttempt.name, schema: LoginAttemptSchema },
    ]),
  ],
  providers: [LoginAttemptsService],
  exports: [LoginAttemptsService],
})
export class LoginAttemptsModule {}
