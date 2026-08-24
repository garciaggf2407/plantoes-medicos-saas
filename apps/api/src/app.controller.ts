import { Controller, Get } from "@nestjs/common";
import { AppService, type HealthReport } from "./app.service";
import { Public } from "./identity/decorators/public.decorator";

@Controller("health")
@Public()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHealth(): Promise<HealthReport> {
    return this.appService.getHealth();
  }
}
