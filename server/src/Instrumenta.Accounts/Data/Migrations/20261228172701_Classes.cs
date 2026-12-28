using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Instrumenta.Accounts.Data.Migrations
{
    /// <inheritdoc />
    public partial class Classes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<Guid>(
                name: "OwnerId",
                table: "plants",
                type: "uuid",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uuid");

            migrationBuilder.AddColumn<Guid>(
                name: "ActivityId",
                table: "plants",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "InjectionCursor",
                table: "plants",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<Guid>(
                name: "StudentId",
                table: "plants",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "TeamId",
                table: "plants",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "classes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    TeacherId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    Term = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Code = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    CreatedUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_classes", x => x.Id);
                    table.ForeignKey(
                        name: "FK_classes_accounts_TeacherId",
                        column: x => x.TeacherId,
                        principalTable: "accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "activities",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClassId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: false),
                    ScenarioId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    PerTeam = table.Column<bool>(type: "boolean", nullable: false),
                    Format = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    WatchdogEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    DiagnosticsEnabled = table.Column<bool>(type: "boolean", nullable: false),
                    FaultSignal = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    Fault = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    FaultAnnounced = table.Column<bool>(type: "boolean", nullable: false),
                    OpensUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    ClosesUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    CreatedUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_activities", x => x.Id);
                    table.ForeignKey(
                        name: "FK_activities_classes_ClassId",
                        column: x => x.ClassId,
                        principalTable: "classes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "class_teams",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    ClassId = table.Column<Guid>(type: "uuid", nullable: false),
                    Name = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    Position = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_class_teams", x => x.Id);
                    table.ForeignKey(
                        name: "FK_class_teams_classes_ClassId",
                        column: x => x.ClassId,
                        principalTable: "classes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "activity_injections",
                columns: table => new
                {
                    Sequence = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    ActivityId = table.Column<Guid>(type: "uuid", nullable: false),
                    PlantId = table.Column<Guid>(type: "uuid", nullable: true),
                    Signal = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    Fault = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                    DurationSeconds = table.Column<double>(type: "double precision", nullable: true),
                    Announced = table.Column<bool>(type: "boolean", nullable: false),
                    Input = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    Value = table.Column<double>(type: "double precision", nullable: true),
                    CreatedUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_activity_injections", x => x.Sequence);
                    table.ForeignKey(
                        name: "FK_activity_injections_activities_ActivityId",
                        column: x => x.ActivityId,
                        principalTable: "activities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_activity_injections_plants_PlantId",
                        column: x => x.PlantId,
                        principalTable: "plants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "class_students",
                columns: table => new
                {
                    ClassId = table.Column<Guid>(type: "uuid", nullable: false),
                    AccountId = table.Column<Guid>(type: "uuid", nullable: false),
                    JoinedUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    TeamId = table.Column<Guid>(type: "uuid", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_class_students", x => new { x.ClassId, x.AccountId });
                    table.ForeignKey(
                        name: "FK_class_students_accounts_AccountId",
                        column: x => x.AccountId,
                        principalTable: "accounts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_class_students_class_teams_TeamId",
                        column: x => x.TeamId,
                        principalTable: "class_teams",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_class_students_classes_ClassId",
                        column: x => x.ClassId,
                        principalTable: "classes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_plants_ActivityId_StudentId",
                table: "plants",
                columns: new[] { "ActivityId", "StudentId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_plants_ActivityId_TeamId",
                table: "plants",
                columns: new[] { "ActivityId", "TeamId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_plants_StudentId",
                table: "plants",
                column: "StudentId");

            migrationBuilder.CreateIndex(
                name: "IX_plants_TeamId",
                table: "plants",
                column: "TeamId");

            migrationBuilder.AddCheckConstraint(
                name: "CK_plants_owner",
                table: "plants",
                sql: "num_nonnulls(\"OwnerId\", \"ActivityId\") = 1 AND num_nonnulls(\"StudentId\", \"TeamId\") = num_nonnulls(\"ActivityId\")");

            migrationBuilder.CreateIndex(
                name: "IX_activities_ClassId",
                table: "activities",
                column: "ClassId");

            migrationBuilder.CreateIndex(
                name: "IX_activity_injections_ActivityId",
                table: "activity_injections",
                column: "ActivityId");

            migrationBuilder.CreateIndex(
                name: "IX_activity_injections_PlantId",
                table: "activity_injections",
                column: "PlantId");

            migrationBuilder.CreateIndex(
                name: "IX_class_students_AccountId",
                table: "class_students",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_class_students_TeamId",
                table: "class_students",
                column: "TeamId");

            migrationBuilder.CreateIndex(
                name: "IX_class_teams_ClassId",
                table: "class_teams",
                column: "ClassId");

            migrationBuilder.CreateIndex(
                name: "IX_classes_Code",
                table: "classes",
                column: "Code",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_classes_TeacherId",
                table: "classes",
                column: "TeacherId");

            migrationBuilder.AddForeignKey(
                name: "FK_plants_accounts_StudentId",
                table: "plants",
                column: "StudentId",
                principalTable: "accounts",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_plants_activities_ActivityId",
                table: "plants",
                column: "ActivityId",
                principalTable: "activities",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_plants_class_teams_TeamId",
                table: "plants",
                column: "TeamId",
                principalTable: "class_teams",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_plants_accounts_StudentId",
                table: "plants");

            migrationBuilder.DropForeignKey(
                name: "FK_plants_activities_ActivityId",
                table: "plants");

            migrationBuilder.DropForeignKey(
                name: "FK_plants_class_teams_TeamId",
                table: "plants");

            migrationBuilder.DropTable(
                name: "activity_injections");

            migrationBuilder.DropTable(
                name: "class_students");

            migrationBuilder.DropTable(
                name: "activities");

            migrationBuilder.DropTable(
                name: "class_teams");

            migrationBuilder.DropTable(
                name: "classes");

            migrationBuilder.DropIndex(
                name: "IX_plants_ActivityId_StudentId",
                table: "plants");

            migrationBuilder.DropIndex(
                name: "IX_plants_ActivityId_TeamId",
                table: "plants");

            migrationBuilder.DropIndex(
                name: "IX_plants_StudentId",
                table: "plants");

            migrationBuilder.DropIndex(
                name: "IX_plants_TeamId",
                table: "plants");

            migrationBuilder.DropCheckConstraint(
                name: "CK_plants_owner",
                table: "plants");

            migrationBuilder.DropColumn(
                name: "ActivityId",
                table: "plants");

            migrationBuilder.DropColumn(
                name: "InjectionCursor",
                table: "plants");

            migrationBuilder.DropColumn(
                name: "StudentId",
                table: "plants");

            migrationBuilder.DropColumn(
                name: "TeamId",
                table: "plants");

            migrationBuilder.AlterColumn<Guid>(
                name: "OwnerId",
                table: "plants",
                type: "uuid",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"),
                oldClrType: typeof(Guid),
                oldType: "uuid",
                oldNullable: true);
        }
    }
}
