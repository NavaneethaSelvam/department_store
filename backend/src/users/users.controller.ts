import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import {
  assertPermission,
  extractCorrelationId,
} from '../common/permissions.guard';
import type { AuthenticatedRequest } from '../common/permissions.guard';
import {
  CreateUserDto,
  UpdateRolePermissionsDto,
  UpdateUserDto,
  UpdateUserStatusDto,
} from './users.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('roles')
  async roles(@Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'users.manage');
    return { success: true, data: await this.users.listRoles() };
  }

  @Patch('roles/:roleId/permissions')
  async updateRolePermissions(
    @Param('roleId') roleId: string,
    @Body() dto: UpdateRolePermissionsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'users.manage');
    return {
      success: true,
      data: await this.users.updateRolePermissions(roleId, dto, req.user, extractCorrelationId(req)),
    };
  }

  @Get()
  async list(@Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'users.manage');
    return { success: true, data: await this.users.list() };
  }

  @Post()
  async create(@Body() dto: CreateUserDto, @Req() req: AuthenticatedRequest) {
    assertPermission(req.user, 'users.manage');
    return {
      success: true,
      data: await this.users.create(dto, req.user, extractCorrelationId(req)),
    };
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'users.manage');
    return {
      success: true,
      data: await this.users.update(id, dto, req.user, extractCorrelationId(req)),
    };
  }

  @Patch(':id/status')
  async setStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertPermission(req.user, 'users.manage');
    return {
      success: true,
      data: await this.users.update(id, { status: dto.status }, req.user, extractCorrelationId(req)),
    };
  }
}
