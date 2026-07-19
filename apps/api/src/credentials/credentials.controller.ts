import { BadRequestException, Body, Controller, Get, Param, Post, Put, Query } from "@nestjs/common";
import { UseFilters, UseInterceptors, UploadedFile, Res } from "@nestjs/common";
import { ArgumentsHost, Catch, ExceptionFilter, PayloadTooLargeException } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { UserRole } from "@prisma/client";
import { Roles } from "../identity/decorators/roles.decorator";
import { CurrentUser } from "../identity/decorators/current-user.decorator";
import type { AuthenticatedUser } from "../identity/guards/authentication.guard";
import { CredentialsService, type DoctorProfileInput, MAX_EVIDENCE_FILE_BYTES } from "./credentials.service";
import { ReviewCredentialUseCase, type ReviewCredentialInput } from "./review-credential.use-case";

/**
 * FileInterceptor + multer, ao estourar limits.fileSize, lança
 * PayloadTooLargeException (413) antes do handler rodar -- fora do
 * alcance de validateEvidenceFile (que devolve 400 para o mesmo
 * limite quando o arquivo chega inteiro). Normaliza para 400 aqui
 * para que "arquivo grande demais" tenha uma única resposta possível
 * (400), qualquer que seja o caminho que a detecta.
 */
@Catch(PayloadTooLargeException)
class EvidenceFileTooLargeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    response.status(400).json({ statusCode: 400, message: "Arquivo deve ter no máximo 5MB" });
  }
}

@Controller()
export class CredentialsController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly reviewCredential: ReviewCredentialUseCase,
  ) {}

  @Put("doctors/me/profile")
  @Roles(UserRole.DOCTOR)
  async upsertOwnProfile(@CurrentUser() actor: AuthenticatedUser, @Body() body: DoctorProfileInput) {
    return this.credentials.upsertOwnProfile(actor, body);
  }

  @Get("doctors/me/profile")
  @Roles(UserRole.DOCTOR)
  async getOwnProfile(@CurrentUser() actor: AuthenticatedUser) {
    return this.credentials.getOwnProfile(actor);
  }

  @Post("doctors/me/credentials")
  @Roles(UserRole.DOCTOR)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_EVIDENCE_FILE_BYTES } }))
  @UseFilters(EvidenceFileTooLargeFilter)
  async submitCredential(
    @CurrentUser() actor: AuthenticatedUser,
    @Body("organizationId") organizationId: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException("Arquivo é obrigatório");
    }
    return this.credentials.submitCredential(actor, {
      organizationId,
      file: { buffer: file.buffer, mimetype: file.mimetype, size: file.size },
    });
  }

  @Get("doctors/me/credentials")
  @Roles(UserRole.DOCTOR)
  async listOwnCredentials(@CurrentUser() actor: AuthenticatedUser) {
    return this.credentials.listOwnCredentials(actor);
  }

  @Get("credentials/pending")
  @Roles(UserRole.HOSPITAL_ADMIN)
  async listPendingCredentials(@CurrentUser() actor: AuthenticatedUser) {
    return this.credentials.listPendingForAdmin(actor);
  }

  @Get("credentials/:id")
  @Roles(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN)
  async getCredential(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Query("organizationId") organizationId: string,
  ) {
    return this.credentials.getCredential(actor, id, organizationId);
  }

  @Get("credentials/:id/evidence")
  @Roles(UserRole.DOCTOR, UserRole.HOSPITAL_ADMIN)
  async getCredentialEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Query("organizationId") organizationId: string,
    @Res() res: Response,
  ): Promise<void> {
    const { buffer, contentType } = await this.credentials.getEvidenceFile(actor, id, organizationId);
    res.set("Content-Type", contentType);
    res.send(buffer);
  }

  @Post("credentials/:id/review")
  @Roles(UserRole.HOSPITAL_ADMIN)
  async reviewCredentialDecision(
    @CurrentUser() actor: AuthenticatedUser,
    @Param("id") id: string,
    @Body() body: ReviewCredentialInput,
  ) {
    return this.reviewCredential.execute(actor, id, body);
  }
}
